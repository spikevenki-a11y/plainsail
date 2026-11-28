import "server-only";
import type Stripe from "stripe";
import { asService, asUser } from "./db";

export const FREE_SEATS = 10;
export const PAID_SEAT_CAP = 1000; // paid plans are billed per seat; this only stops runaway invites

export type Billing = {
  orgId: string; orgName: string; plan: "free" | "team" | "business"; seatLimit: number; members: number; myRole: string;
  sub: { status: string; seats: number; currentPeriodEnd: string | null; cancelAtPeriodEnd: boolean; stripeCustomerId: string } | null;
};
/** Owners and admins see billing (RLS on subscriptions agrees). */
export async function getBilling(uid: string, orgId: string): Promise<Billing | null> {
  return asUser(uid, async (tx) => {
    const [o] = await tx<{ orgId: string; orgName: string; plan: Billing["plan"]; seatLimit: number; myRole: string | null; members: number }[]>`
      select o.id as org_id, o.name as org_name, o.plan, o.seat_limit, org_role(o.id) as my_role, (select count(*) from org_members m where m.org_id = o.id)::int as members
      from orgs o where o.id = ${orgId}`;
    if (!o?.myRole) return null;
    const [s] = await tx<NonNullable<Billing["sub"]>[]>`select status, seats, current_period_end, cancel_at_period_end, stripe_customer_id from subscriptions where org_id = ${orgId}`;
    return { ...o, myRole: o.myRole, sub: s ?? null };
  });
}
export async function setCustomer(orgId: string, customerId: string) {
  await asService((tx) => tx`
    insert into subscriptions (org_id, stripe_customer_id, status) values (${orgId}, ${customerId}, 'incomplete')
    on conflict (org_id) do update set stripe_customer_id = excluded.stripe_customer_id`);
}

const periodEnd = (s: Stripe.Subscription) => {
  // newer API versions keep the period on the item
  const t = (s as unknown as { current_period_end?: number }).current_period_end ?? s.items?.data?.[0]?.current_period_end;
  return t ? new Date(t * 1000).toISOString() : null;
};
const paid = (status: string) => ["active", "trialing", "past_due"].includes(status);
const toStatus = (s: string) => (["trialing", "active", "past_due", "canceled", "incomplete"].includes(s) ? s : s === "unpaid" ? "past_due" : s === "incomplete_expired" ? "canceled" : "incomplete");

/**
 * Applies one Stripe event exactly once. The event id is recorded in the same transaction as its
 * effects, so a failure rolls both back and Stripe's retry runs it again; a duplicate is a no-op.
 */
export async function applyStripeEvent(event: Stripe.Event): Promise<"applied" | "duplicate" | "ignored"> {
  return asService(async (tx) => {
    const fresh = await tx`insert into stripe_events (id, type) values (${event.id}, ${event.type}) on conflict (id) do nothing returning id`;
    if (!fresh.length) return "duplicate";
    const at = new Date(event.created * 1000).toISOString();
    let result: "applied" | "ignored" = "applied";
    switch (event.type) {
      case "checkout.session.completed": {
        const s = event.data.object as Stripe.Checkout.Session;
        const orgId = s.client_reference_id ?? s.metadata?.org_id;
        if (!orgId || s.mode !== "subscription") { result = "ignored"; break; }
        await tx`
          insert into subscriptions (org_id, stripe_customer_id, stripe_subscription_id, status)
          values (${orgId}, ${String(s.customer)}, ${String(s.subscription)}, 'incomplete')
          on conflict (org_id) do update set stripe_customer_id = excluded.stripe_customer_id, stripe_subscription_id = excluded.stripe_subscription_id`;
        break;
      }
      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted": {
        const sub = event.data.object as Stripe.Subscription;
        const customer = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
        const [row] = await tx<{ orgId: string; lastEventAt: string | null }[]>`
          select org_id, last_event_at from subscriptions where stripe_customer_id = ${customer} or org_id::text = ${sub.metadata?.org_id ?? ""} limit 1`;
        const orgId = row?.orgId ?? sub.metadata?.org_id;
        if (!orgId) { result = "ignored"; break; }
        if (row?.lastEventAt && Date.parse(row.lastEventAt) > Date.parse(at)) { result = "ignored"; break; } // older than what we have
        const status = event.type === "customer.subscription.deleted" ? "canceled" : toStatus(sub.status);
        const seats = sub.items?.data?.[0]?.quantity ?? 1;
        await tx`
          insert into subscriptions (org_id, stripe_customer_id, stripe_subscription_id, status, seats, current_period_end, stripe_price_id, cancel_at_period_end, last_event_at)
          values (${orgId}, ${customer}, ${sub.id}, ${status}, ${seats}, ${periodEnd(sub)}, ${sub.items?.data?.[0]?.price?.id ?? null}, ${!!sub.cancel_at_period_end}, ${at})
          on conflict (org_id) do update set stripe_customer_id = excluded.stripe_customer_id, stripe_subscription_id = excluded.stripe_subscription_id,
            status = excluded.status, seats = excluded.seats, current_period_end = excluded.current_period_end, stripe_price_id = excluded.stripe_price_id,
            cancel_at_period_end = excluded.cancel_at_period_end, last_event_at = excluded.last_event_at`;
        await tx`update orgs set plan = ${paid(status) ? "team" : "free"}, seat_limit = ${paid(status) ? PAID_SEAT_CAP : FREE_SEATS} where id = ${orgId}`;
        break;
      }
      case "invoice.payment_failed": {
        const inv = event.data.object as Stripe.Invoice;
        const customer = typeof inv.customer === "string" ? inv.customer : inv.customer?.id;
        const [row] = await tx<{ orgId: string }[]>`select org_id from subscriptions where stripe_customer_id = ${customer ?? ""}`;
        if (!row) { result = "ignored"; break; }
        await tx`update subscriptions set status = 'past_due' where org_id = ${row.orgId}`;
        // tell the owners in the app; the email job sends it on
        await tx`
          insert into notifications (user_id, org_id, kind, payload)
          select user_id, org_id, 'status', ${tx.json({ text: "couldn’t take your last payment. Update your card in Plan and billing to keep your plan." })}
          from org_members where org_id = ${row.orgId} and role = 'owner'`;
        break;
      }
      default: result = "ignored";
    }
    await tx`update stripe_events set processed_at = now() where id = ${event.id}`;
    return result;
  });
}

/** For the seats-sync job: paid orgs whose member count differs from what Stripe bills. */
export async function seatMismatches() {
  return asService((tx) => tx<{ orgId: string; subscriptionId: string; seats: number; members: number }[]>`
    select s.org_id, s.stripe_subscription_id as subscription_id, s.seats, (select count(*) from org_members m where m.org_id = s.org_id)::int as members
    from subscriptions s where s.status in ('active', 'trialing') and s.stripe_subscription_id is not null
      and s.seats <> (select count(*) from org_members m where m.org_id = s.org_id)`);
}
