import { NextResponse, type NextRequest } from "next/server";
import type Stripe from "stripe";
import { applyStripeEvent } from "@/lib/data/billing";
import { stripe } from "@/lib/stripe";

// Stripe → us. The signature is checked against the raw body before anything else is read.
export async function POST(req: NextRequest) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const sig = req.headers.get("stripe-signature");
  if (!secret || !sig) return new NextResponse("missing signature", { status: 400 });
  const body = await req.text();
  let event: Stripe.Event;
  try { event = stripe().webhooks.constructEvent(body, sig, secret); }
  catch { return new NextResponse("bad signature", { status: 400 }); }
  try {
    const result = await applyStripeEvent(event);
    return NextResponse.json({ received: true, result });
  } catch (e) {
    console.error("[stripe] handler failed", event.type, (e as Error).message);
    return new NextResponse("handler error", { status: 500 }); // Stripe retries; the event id was rolled back with the work
  }
}
