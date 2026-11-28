import { NextResponse } from "next/server";
import * as data from "@/lib/data";
import { getBilling, setCustomer } from "@/lib/data/billing";
import { currentUserId } from "@/lib/session";
import { siteUrl } from "@/lib/config";
import { billingConfigured, stripe } from "@/lib/stripe";

// Owner starts a subscription: Stripe-hosted Checkout, quantity = current members. No card forms here.
export async function POST() {
  const back = (q: string) => NextResponse.redirect(new URL(`/admin/billing?${q}`, siteUrl()), 303);
  if (!billingConfigured()) return back("error=config");
  const uid = await currentUserId();
  if (!uid) return NextResponse.redirect(new URL("/login", siteUrl()), 303);
  const orgs = await data.listOrgs(uid);
  const b = orgs[0] ? await getBilling(uid, orgs[0].id) : null;
  if (!b || b.myRole !== "owner") return back("error=owner");
  if (b.sub && ["active", "trialing", "past_due"].includes(b.sub.status)) return back("error=already");
  const me = await data.getUser(uid);
  try {
    const s = stripe();
    let customer = b.sub?.stripeCustomerId;
    if (!customer) {
      customer = (await s.customers.create({ name: b.orgName, email: me?.email || undefined, metadata: { org_id: b.orgId } }, { idempotencyKey: `customer-${b.orgId}` })).id;
      await setCustomer(b.orgId, customer);
    }
    const session = await s.checkout.sessions.create({
      mode: "subscription",
      customer,
      client_reference_id: b.orgId,
      line_items: [{ price: process.env.STRIPE_PRICE_TEAM!, quantity: Math.max(1, b.members) }],
      subscription_data: { metadata: { org_id: b.orgId } },
      allow_promotion_codes: true,
      billing_address_collection: "auto",
      success_url: `${siteUrl()}/admin/billing?checkout=success`,
      cancel_url: `${siteUrl()}/admin/billing?checkout=cancelled`,
    });
    return NextResponse.redirect(session.url!, 303);
  } catch (e) {
    console.error("[billing] checkout", (e as Error).message);
    return back("error=stripe");
  }
}
