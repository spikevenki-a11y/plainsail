import { Suspense } from "react";
import { requireMember } from "@/lib/session";
import { getBilling, FREE_SEATS } from "@/lib/data/billing";
import { billingConfigured } from "@/lib/stripe";
import { Badge } from "@/components/ui/display";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/app/auth-card";
import { PageSkeleton } from "@/components/app/skeletons";

export const metadata = { title: "Plan and billing" };
type Props = { searchParams: Promise<Record<string, string | undefined>> };
const messages: Record<string, [tone: "ok" | "err" | "info", text: string]> = {
  "checkout=success": ["ok", "Thanks! Your plan updates as soon as Stripe confirms the payment, usually within seconds."],
  "checkout=cancelled": ["info", "Checkout was cancelled. Nothing was charged."],
  "error=config": ["err", "Billing isn’t set up on this server yet."],
  "error=owner": ["err", "Only the team owner can change the plan."],
  "error=already": ["info", "You already have a paid plan. Use Manage billing to change it."],
  "error=stripe": ["err", "We couldn’t reach the payment provider. Try again in a minute."],
};

export default function Page(props: Props) {
  return <main id="main" className="min-h-0 flex-1 overflow-y-auto"><Suspense fallback={<PageSkeleton />}><Billing {...props} /></Suspense></main>;
}
async function Billing({ searchParams }: Props) {
  const [{ user, org }, sp] = await Promise.all([requireMember(), searchParams]);
  const b = await getBilling(user.id, org.id);
  if (!b) return null;
  const key = Object.keys(messages).find((k) => { const [a, v] = k.split("="); return sp[a] === v; });
  const canManage = b.myRole === "owner" || b.myRole === "admin";
  const paid = b.plan !== "free";
  return (
    <div className="mx-auto w-full max-w-[720px] px-4 py-6 sm:px-6">
      <h1 className="text-lg font-semibold">Plan and billing</h1>
      {key && <Notice tone={messages[key][0]}>{messages[key][1]}</Notice>}
      <section className="mt-6 rounded-md border border-border p-5" aria-labelledby="plan-h">
        <div className="flex items-center gap-2"><h2 id="plan-h" className="font-semibold">{paid ? "Team plan" : "Free plan"}</h2>{b.sub?.status === "past_due" && <Badge tone="danger">Payment failed</Badge>}{b.sub?.cancelAtPeriodEnd && <Badge tone="warning">Cancels at period end</Badge>}</div>
        <p className="mt-1 text-fg-muted">
          {paid ? `${b.members} ${b.members === 1 ? "person" : "people"}, billed per person.${b.sub?.currentPeriodEnd ? ` Next renewal ${new Date(b.sub.currentPeriodEnd).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}.` : ""}`
                : `${b.members} of ${FREE_SEATS} people used. Upgrade for more people.`}
        </p>
        {!canManage ? <p className="mt-4 text-fg-muted">Ask the team owner to change the plan.</p>
          : !billingConfigured() ? <Notice tone="info">Billing isn’t configured on this server (Stripe keys missing).</Notice>
          : paid || b.sub?.stripeCustomerId ? (
            <form action="/api/billing/portal" method="post" className="mt-4">
              <Button type="submit" variant={paid ? "secondary" : "primary"}>Manage billing</Button>
              <p className="mt-2 text-sm text-fg-muted">Change seats, update your card, download invoices or cancel. Cancelling takes one click and keeps your plan until the end of the period you paid for.</p>
            </form>
          ) : null}
        {canManage && billingConfigured() && !paid && b.myRole === "owner" && (
          <form action="/api/billing/checkout" method="post" className="mt-4">
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-sm font-semibold">Team plan: unlimited people</legend>
              <label className="flex items-center gap-2"><input type="radio" name="interval" value="month" defaultChecked className="accent-accent" /> Monthly, per person</label>
              {process.env.STRIPE_PRICE_TEAM_YEARLY && <label className="flex items-center gap-2"><input type="radio" name="interval" value="year" className="accent-accent" /> Yearly, per person (2 months free)</label>}
            </fieldset>
            <Button type="submit" variant="primary" className="mt-3">Try Team free</Button>
            <p className="mt-2 text-sm text-fg-muted">Your first {process.env.TRIAL_DAYS ?? 14} days need no card. If you don’t add one, the team goes back to Free; you’re never charged by surprise.</p>
          </form>
        )}
      </section>
    </div>
  );
}
