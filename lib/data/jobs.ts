import "server-only";
import { asService } from "./db";
import { digestEmail, sendEmail } from "../email";
import { signUnsubscribe } from "../tokens";
import { seatMismatches } from "./billing";

/*
 * Scheduled work. Each job is safe to run twice (idempotent) and small per run (batched).
 * Failures retry on the next run; after MAX_ATTEMPTS they go to job_failures (the dead-letter log).
 * All times are UTC in the database.
 */
const MAX_ATTEMPTS = 5;
type JobResult = Record<string, number>;

async function deadLetter(job: string, ref: string, payload: unknown, error: string) {
  await asService((tx) => tx`insert into job_failures (job, ref, payload, error) values (${job}, ${ref}, ${tx.json(payload as object)}, ${error.slice(0, 1000)})`);
}

/** Unread notifications → one digest email per person. Waits 2 minutes so bursts group together. */
export async function notifyEmail(): Promise<JobResult> {
  let sent = 0, skipped = 0, failed = 0, dead = 0;
  // people opted out: mark as handled so they don't pile up
  skipped = (await asService((tx) => tx`
    update notifications n set emailed_at = now() from profiles p
    where p.id = n.user_id and not p.email_notifications and n.emailed_at is null and n.email_dead_at is null returning n.id`)).length;
  // read in the app already: no need to email
  skipped += (await asService((tx) => tx`update notifications set emailed_at = now() where emailed_at is null and email_dead_at is null and read_at is not null returning id`)).length;

  const users = await asService((tx) => tx<{ userId: string }[]>`
    select distinct user_id from notifications where emailed_at is null and email_dead_at is null and created_at < now() - interval '2 minutes' limit 50`);
  for (const { userId } of users) {
    await asService(async (tx) => {
      // lock this person's pending rows so two runs can't send the same digest
      const rows = await tx<{ id: string; text: string; actor: string | null; itemKey: string | null; attempts: number; email: string | null; name: string }[]>`
        select n.id, n.payload ->> 'text' as text, a.display_name as actor, n.email_attempts as attempts, p.email, p.display_name as name,
          (select s.key || '-' || w.number from work_items w join spaces s on s.id = w.space_id where w.id = n.work_item_id) as item_key
        from notifications n join profiles p on p.id = n.user_id left join profiles a on a.id = n.actor_id
        where n.user_id = ${userId} and n.emailed_at is null and n.email_dead_at is null
        order by n.created_at limit 20 for update of n skip locked`;
      if (!rows.length || !rows[0].email) return;
      const ids = rows.map((r) => r.id);
      try {
        await sendEmail(digestEmail({ to: rows[0].email, name: rows[0].name, items: rows.map((r) => ({ actor: r.actor ?? "We", text: r.text, itemKey: r.itemKey })), unsubscribeToken: signUnsubscribe(userId) }));
        await tx`update notifications set emailed_at = now(), email_last_error = null where id = any(${ids}::uuid[])`;
        sent++;
      } catch (e) {
        const msg = (e as Error).message;
        const attempts = Math.max(...rows.map((r) => r.attempts)) + 1;
        if (attempts >= MAX_ATTEMPTS) {
          await tx`update notifications set email_attempts = ${attempts}, email_last_error = ${msg}, email_dead_at = now() where id = any(${ids}::uuid[])`;
          await deadLetter("notify-email", userId, { notifications: ids }, msg); dead++;
        } else {
          await tx`update notifications set email_attempts = ${attempts}, email_last_error = ${msg} where id = any(${ids}::uuid[])`; failed++;
        }
      }
    });
  }
  return { sent, skipped, failed, dead };
}

/** Items soft-deleted more than 30 days ago are removed for good. */
export async function purgeDeleted(): Promise<JobResult> {
  const files = await asService((tx) => tx<{ storagePath: string }[]>`
    select a.storage_path from attachments a join work_items w on w.id = a.work_item_id where w.deleted_at < now() - interval '30 days'`);
  const r = await asService((tx) => tx`delete from work_items where deleted_at < now() - interval '30 days' returning id`);
  const { removeObjects } = await import("../storage");
  await removeObjects(files.map((f) => f.storagePath)).catch(async (e) => deadLetter("purge-deleted", "storage", { count: files.length }, (e as Error).message));
  return { purged: r.length, files: files.length };
}
export async function expireInvites(): Promise<JobResult> {
  const r = await asService((tx) => tx`delete from invites where accepted_at is null and expires_at < now() - interval '7 days' returning id`);
  return { removed: r.length };
}
export async function cleanupRateLimits(): Promise<JobResult> {
  const r = await asService((tx) => tx`delete from rate_limits where window_start < now() - interval '1 day' returning key`);
  return { removed: r.length };
}
/** Bills match headcount: update Stripe's quantity when members join or leave. */
export async function seatsSync(): Promise<JobResult> {
  const list = await seatMismatches();
  if (!list.length) return { updated: 0 };
  const { stripe } = await import("../stripe");
  const s = stripe();
  let updated = 0, failed = 0;
  for (const m of list) {
    try {
      const sub = await s.subscriptions.retrieve(m.subscriptionId);
      const item = sub.items.data[0];
      await s.subscriptionItems.update(item.id, { quantity: Math.max(1, m.members), proration_behavior: "create_prorations" }, { idempotencyKey: `seats-${m.orgId}-${m.members}-${new Date().toISOString().slice(0, 13)}` });
      updated++; // the subscription.updated webhook writes the new seat count back
    } catch (e) { failed++; await deadLetter("seats-sync", m.orgId, m, (e as Error).message); }
  }
  return { updated, failed };
}

export const jobs = {
  "notify-email": notifyEmail,
  "purge-deleted": purgeDeleted,
  "expire-invites": expireInvites,
  "cleanup-rate-limits": cleanupRateLimits,
  "seats-sync": seatsSync,
} as const;
