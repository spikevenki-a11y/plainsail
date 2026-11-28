// Billing webhooks, email jobs, invites and unsubscribe, against the local database.
// Run after `npm run db:reset`: npx tsx --env-file=.env.local --conditions=react-server tests/db/backend.test.mts
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import type Stripe from "stripe";
import * as data from "../../lib/data/pg.ts";
import { applyStripeEvent } from "../../lib/data/billing.ts";
import { notifyEmail } from "../../lib/data/jobs.ts";
import { signUnsubscribe, verifyUnsubscribe } from "../../lib/tokens.ts";
import { asService, sql } from "../../lib/data/db.ts";

let passed = 0;
async function t(name: string, fn: () => Promise<void>) {
  try { await fn(); passed++; console.log("  ✓", name); }
  catch (e) { console.log("  ✗", name, "\n    ", (e as Error).message); process.exitCode = 1; }
}
const [{ id: orgId }] = await asService((tx) => tx<{ id: string }[]>`select id from orgs where slug = 'acme-studio'`);
const profile = async (email: string) => (await asService((tx) => tx<{ id: string }[]>`select id from profiles where email = ${email}`))[0].id;
const priya = await profile("priya@acme.test");
const org = async () => (await asService((tx) => tx<{ plan: string; seatLimit: number }[]>`select plan, seat_limit from orgs where id = ${orgId}`))[0];
let n = 0;
const ev = (type: string, object: object, createdOffset = 0): Stripe.Event =>
  ({ id: `evt_test_${Date.now()}_${n++}`, type, created: Math.floor(Date.now() / 1000) + createdOffset, object: "event", data: { object } } as unknown as Stripe.Event);
const sub = (status: string, extra: object = {}) => ({
  id: "sub_test_1", object: "subscription", customer: "cus_test_1", status, cancel_at_period_end: false, metadata: { org_id: orgId },
  items: { data: [{ id: "si_1", quantity: 5, current_period_end: Math.floor(Date.now() / 1000) + 30 * 864e2, price: { id: "price_team" } }] }, ...extra,
});

console.log("stripe webhook handling");
await t("checkout.session.completed links the customer to the org", async () => {
  assert.equal(await applyStripeEvent(ev("checkout.session.completed", { mode: "subscription", client_reference_id: orgId, customer: "cus_test_1", subscription: "sub_test_1" })), "applied");
  const [s] = await asService((tx) => tx<{ status: string }[]>`select status from subscriptions where org_id = ${orgId}`);
  assert.equal(s.status, "incomplete"); assert.equal((await org()).plan, "free");
});
const created = ev("customer.subscription.created", sub("active"), 1);
await t("subscription.created (active) upgrades the plan and seat limit", async () => {
  assert.equal(await applyStripeEvent(created), "applied");
  assert.deepEqual(await org(), { plan: "team", seatLimit: 1000 });
});
await t("the same event delivered twice is a no-op", async () => {
  assert.equal(await applyStripeEvent(created), "duplicate");
});
await t("an older event arriving late doesn't overwrite newer state", async () => {
  assert.equal(await applyStripeEvent(ev("customer.subscription.updated", sub("canceled"), -3600)), "ignored");
  assert.equal((await org()).plan, "team");
});
await t("invoice.payment_failed marks past_due and tells the owner", async () => {
  assert.equal(await applyStripeEvent(ev("invoice.payment_failed", { customer: "cus_test_1" }, 2)), "applied");
  const [s] = await asService((tx) => tx<{ status: string }[]>`select status from subscriptions where org_id = ${orgId}`);
  assert.equal(s.status, "past_due");
  const notes = await data.listNotifications(priya);
  assert.ok(notes.some((x) => x.text.includes("couldn’t take your last payment")));
  assert.equal((await org()).plan, "team"); // grace period while Stripe retries
});
await t("subscription.deleted drops back to Free", async () => {
  assert.equal(await applyStripeEvent(ev("customer.subscription.deleted", sub("canceled"), 3)), "applied");
  assert.deepEqual(await org(), { plan: "free", seatLimit: 10 });
});
await t("a handler failure rolls back the event id so Stripe's retry runs it", async () => {
  const bad = ev("customer.subscription.updated", sub("active", { metadata: { org_id: "not-a-uuid" }, customer: "cus_unknown" }), 4);
  await assert.rejects(applyStripeEvent(bad));
  const rows = await asService((tx) => tx`select 1 from stripe_events where id = ${bad.id}`);
  assert.equal(rows.length, 0);
});
await t("unrelated events are recorded and ignored", async () => {
  assert.equal(await applyStripeEvent(ev("customer.created", { id: "cus_x" })), "ignored");
});

console.log("email jobs");
const outbox = path.join(process.cwd(), ".data", "outbox");
await t("digest groups a person's notifications into one email, then marks them sent", async () => {
  fs.rmSync(outbox, { recursive: true, force: true });
  await asService((tx) => tx`update notifications set created_at = created_at - interval '5 minutes', read_at = null where emailed_at is null`);
  const pending = await asService((tx) => tx<{ userId: string }[]>`select distinct user_id from notifications where emailed_at is null`);
  delete process.env.RESEND_API_KEY;
  const r = await notifyEmail();
  assert.equal(r.sent, pending.length);
  const files = fs.readdirSync(outbox);
  assert.equal(files.length, pending.length);
  const mail = JSON.parse(fs.readFileSync(path.join(outbox, files[0]), "utf8"));
  assert.match(mail.html, /Turn off email notifications/); assert.match(mail.text, /unsubscribe/);
  assert.ok(mail.unsubscribe);
  const again = await notifyEmail(); assert.equal(again.sent, 0); // idempotent
});
await t("failures retry, then land in the dead-letter log after 5 attempts", async () => {
  const sam = await profile("sam@acme.test");
  await asService((tx) => tx`insert into notifications (user_id, org_id, kind, payload, created_at) values (${sam}, ${orgId}, 'comment', ${tx.json({ text: "commented on WEB-1" })}, now() - interval '10 minutes')`);
  process.env.RESEND_API_KEY = "re_invalid_for_test"; // provider call fails (no network / bad key)
  let last = {} as Record<string, number>;
  for (let i = 0; i < 5; i++) last = await notifyEmail();
  delete process.env.RESEND_API_KEY;
  assert.equal(last.dead, 1);
  const [f] = await asService((tx) => tx<{ job: string }[]>`select job from job_failures where ref = ${sam} order by id desc limit 1`);
  assert.equal(f.job, "notify-email");
  const [row] = await asService((tx) => tx<{ attempts: number; dead: boolean }[]>`select email_attempts as attempts, email_dead_at is not null as dead from notifications where user_id = ${sam} order by created_at desc limit 1`);
  assert.deepEqual(row, { attempts: 5, dead: true });
});
await t("people who turned email off aren't emailed", async () => {
  const lena = await profile("lena@acme.test");
  await data.setEmailNotifications(lena, false);
  await asService((tx) => tx`insert into notifications (user_id, org_id, kind, payload, created_at) values (${lena}, ${orgId}, 'mention', ${tx.json({ text: "mentioned you on WEB-2" })}, now() - interval '10 minutes')`);
  fs.rmSync(outbox, { recursive: true, force: true });
  const r = await notifyEmail();
  assert.equal(r.sent, 0); assert.ok(r.skipped >= 1);
  await data.setEmailNotifications(lena, true);
});

console.log("invites and unsubscribe");
await t("invite → new person signs up with that email → joins the team", async () => {
  const email = `newhire${Date.now()}@acme.test`;
  const r = await data.inviteMembers(priya, orgId, [email, "not-an-email", "sam@acme.test"]);
  assert.ok(r.ok); assert.equal(r.data.invited, 1); assert.equal(r.data.skipped.length, 2);
  const u = await data.signUp("New Hire", email); assert.ok(u.ok);
  const orgs = await data.listOrgs(u.data.id); assert.equal(orgs[0]?.id, orgId);
});
await t("invite link only works for the address it was sent to", async () => {
  const r = await data.inviteMembers(priya, orgId, [`someone${Date.now()}@acme.test`]); assert.ok(r.ok);
  const stranger = await data.signUp("Stranger", `stranger${Date.now()}@else.test`); assert.ok(stranger.ok);
  const a = await data.acceptInvite(stranger.data.id, r.data.tokens[0].token);
  assert.equal(a.ok, false); assert.match(!a.ok ? a.error : "", /Sign in with that address/);
  const bogus = await data.acceptInvite(stranger.data.id, "not-a-real-token");
  assert.equal(bogus.ok, false);
});
await t("inviting the same address again re-sends with a new link and no extra seat", async () => {
  const email = `again${Date.now()}@acme.test`;
  const a = await data.inviteMembers(priya, orgId, [email]); assert.ok(a.ok);
  const b = await data.inviteMembers(priya, orgId, [email]); assert.ok(b.ok);
  assert.equal(b.data.invited, 1); assert.notEqual(a.data.tokens[0].token, b.data.tokens[0].token);
  const old = await data.signUp("Other", `other${Date.now()}@x.test`); assert.ok(old.ok);
  const stale = await data.acceptInvite(old.data.id, a.data.tokens[0].token); assert.equal(stale.ok, false); // old link is dead
  const [{ n }] = await asService((tx) => tx<{ n: number }[]>`select count(*)::int as n from invites where lower(email) = ${email}`); assert.equal(n, 1);
});
await t("members can't invite", async () => {
  const sam = await profile("sam@acme.test");
  const r = await data.inviteMembers(sam, orgId, ["x@y.test"]); assert.equal(r.ok, false);
});
await t("unsubscribe tokens verify and can't be forged", async () => {
  const tok = signUnsubscribe(priya);
  assert.equal(verifyUnsubscribe(tok), priya);
  assert.equal(verifyUnsubscribe(tok.slice(0, -2) + "xx"), null);
  assert.equal(verifyUnsubscribe(`${await profile("sam@acme.test")}.${tok.split(".")[1]}`), null);
});

console.log(`\n${passed} passed${process.exitCode ? ", some FAILED" : ""}`);
await sql().end();
