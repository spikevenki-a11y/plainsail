import { NextResponse } from "next/server";
import * as data from "@/lib/data";
import { getBilling } from "@/lib/data/billing";
import { currentUserId } from "@/lib/session";
import { siteUrl } from "@/lib/config";
import { billingConfigured, stripe } from "@/lib/stripe";

// Stripe's Customer Portal: change seats, update the card, see invoices, cancel in one click.
export async function POST() {
  const back = (q: string) => NextResponse.redirect(new URL(`/admin/billing?${q}`, siteUrl()), 303);
  if (!billingConfigured()) return back("error=config");
  const uid = await currentUserId();
  if (!uid) return NextResponse.redirect(new URL("/login", siteUrl()), 303);
  const orgs = await data.listOrgs(uid);
  const b = orgs[0] ? await getBilling(uid, orgs[0].id) : null;
  if (!b || !["owner", "admin"].includes(b.myRole) || !b.sub) return back("error=owner");
  try {
    const p = await stripe().billingPortal.sessions.create({ customer: b.sub.stripeCustomerId, return_url: `${siteUrl()}/admin/billing` });
    return NextResponse.redirect(p.url, 303);
  } catch (e) {
    console.error("[billing] portal", (e as Error).message);
    return back("error=stripe");
  }
}
