// HTTP checks against a running server started with STRIPE_WEBHOOK_SECRET=whsec_test_local and STRIPE_SECRET_KEY=sk_test_dummy.
import assert from "node:assert/strict";
import Stripe from "stripe";
const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const stripe = new Stripe("sk_test_dummy");
let passed = 0;
async function t(name, fn) { try { await fn(); passed++; console.log("  ✓", name); } catch (e) { console.log("  ✗", name, "\n    ", e.message); process.exitCode = 1; } }
const post = (path, body, headers = {}) => fetch(BASE + path, { method: "POST", body, headers, redirect: "manual" });

const payload = JSON.stringify({ id: `evt_http_${Date.now()}`, object: "event", type: "customer.created", created: Math.floor(Date.now() / 1000), data: { object: { id: "cus_http" } } });
await t("webhook: no signature → 400", async () => { assert.equal((await post("/api/webhooks/stripe", payload)).status, 400); });
await t("webhook: wrong secret → 400", async () => {
  const sig = stripe.webhooks.generateTestHeaderString({ payload, secret: "whsec_wrong" });
  assert.equal((await post("/api/webhooks/stripe", payload, { "stripe-signature": sig })).status, 400);
});
await t("webhook: tampered body → 400", async () => {
  const sig = stripe.webhooks.generateTestHeaderString({ payload, secret: "whsec_test_local" });
  assert.equal((await post("/api/webhooks/stripe", payload.replace("cus_http", "cus_evil"), { "stripe-signature": sig })).status, 400);
});
await t("webhook: valid signature → 200, then duplicate", async () => {
  const sig = stripe.webhooks.generateTestHeaderString({ payload, secret: "whsec_test_local" });
  const a = await (await post("/api/webhooks/stripe", payload, { "stripe-signature": sig })).json();
  const b = await (await post("/api/webhooks/stripe", payload, { "stripe-signature": sig })).json();
  assert.equal(a.result, "ignored"); assert.equal(b.result, "duplicate");
});
await t("cron: no or wrong secret → 401", async () => {
  assert.equal((await fetch(`${BASE}/api/cron/notify-email`)).status, 401);
  assert.equal((await fetch(`${BASE}/api/cron/notify-email`, { headers: { authorization: "Bearer nope" } })).status, 401);
});
await t("cron: right secret runs the job", async () => {
  const r = await fetch(`${BASE}/api/cron/purge-deleted`, { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
  assert.equal(r.status, 200); assert.equal((await r.json()).ok, true);
});
await t("cron: unknown job → 404", async () => {
  assert.equal((await fetch(`${BASE}/api/cron/rm-rf`, { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } })).status, 404);
});
await t("unsubscribe: forged token → 400", async () => { assert.equal((await fetch(`${BASE}/api/email/unsubscribe?t=abc.def`)).status, 400); });
await t("billing: checkout while signed out → login, never Stripe", async () => {
  const r = await post("/api/billing/checkout");
  assert.equal(r.status, 303); assert.match(r.headers.get("location"), /\/login|error=config/);
});
await t("auth callback without a link → back to login with an error", async () => {
  const r = await fetch(`${BASE}/auth/callback?next=//evil.example`, { redirect: "manual" });
  assert.match(r.headers.get("location") ?? "", /\/login\?error=/);
});
await t("no secrets in client JS bundles", async () => {
  const html = await (await fetch(`${BASE}/login`)).text();
  const scripts = [...html.matchAll(/src="(\/_next\/static\/[^"]+\.js)"/g)].map((m) => m[1]);
  for (const s of scripts) {
    const js = await (await fetch(BASE + s)).text();
    for (const secret of ["local-cron-secret", "local-dev-secret", "whsec_test_local", "sk_test_dummy", "postgres://"]) assert.ok(!js.includes(secret), `${secret} leaked into ${s}`);
  }
});
console.log(`\n${passed} passed${process.exitCode ? ", some FAILED" : ""}`);
