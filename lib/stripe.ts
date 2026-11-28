import "server-only";
import Stripe from "stripe";

export function stripe() {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("STRIPE_SECRET_KEY is not set.");
  if (process.env.VERCEL_ENV !== "production" && key.startsWith("sk_live_")) throw new Error("Refusing a live Stripe key outside production. Use test keys until launch.");
  return new Stripe(key, { maxNetworkRetries: 2, appInfo: { name: "app" } });
}
export const billingConfigured = () => !!(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_PRICE_TEAM && process.env.STRIPE_WEBHOOK_SECRET);
