import type { Metadata } from "next";
import Link from "next/link";
import { Check, Gauge, Keyboard, LayoutGrid, ListChecks, SlidersHorizontal, FileText } from "lucide-react";
import { buttonStyles } from "@/components/ui/button";
import { Mark, Wordmark } from "@/components/ui/logo";
import { BRAND } from "@/lib/brand";

export const metadata: Metadata = {
  title: { absolute: `${BRAND.name}: the tracker that keeps up with your team` },
  description: BRAND.description,
};

// Copy lives in replica/launch/landing.md; keep the two in step.
const steps = [
  ["Name your team and make a project", "Scrum or Kanban. That’s the setup."],
  ["Fill the backlog", "Press C anywhere and type. Rank by dragging, or with the keyboard."],
  ["Run the sprint", "Start it, move cards across the board, close it, and read the report."],
] as const;

const features = [
  { Icon: Gauge, title: "Fast on purpose", body: "Every release is tested against a speed budget: server responses under 200 ms, and items that open the moment you click." },
  { Icon: SlidersHorizontal, title: "Simple by default", body: "New projects start with only the fields you need. Turn on points, labels or due dates when your team wants them." },
  { Icon: Keyboard, title: "Fewer clicks", body: "Single keys on an open item: S status, A assignee, I take it, P priority, M move to a sprint. Press ? for the list." },
  { Icon: ListChecks, title: "Defaults that save typing", body: "Each work type can start with an assignee, a priority, labels and a description template." },
  { Icon: LayoutGrid, title: "Cards show what you choose", body: "Pick the fields on board cards, including due dates that turn red when they’re late." },
  { Icon: FileText, title: "Markdown, or not", body: "Write with formatting, or switch to plain markdown. Nothing you type is ever silently dropped." },
] as const;

const parity = ["Backlog and sprints", "Boards with WIP limits", "List, search and saved filters", "Burndown, velocity and sprint reports", "Attachments and linked items", "Roles and permissions"];

const faqs = [
  ["Is Free really free?", "Yes, for up to 10 people, with every feature. When an 11th person needs to join, an owner chooses to upgrade. Nothing switches plan on its own."],
  ["What happens when the trial ends?", "If you didn’t add a card, the team goes back to Free and keeps all its work. We never charge without a card you chose to add."],
  ["Can I import from the tracker we use now?", "Not yet. A CSV import is planned. Until then, small backlogs are quick to recreate with C."],
  ["Can we run it on our own servers?", "Not yet. One-file project export and a self-hosting guide are planned."],
  ["Is my data private?", "Each team’s data is separated in the database itself, files are stored privately and served only to people who can see the item, and you can delete your account yourself at any time."],
  ["Does it work on phones?", "Yes, in the browser, down to small screens. Native apps aren’t available yet."],
  ["Can people use it with a keyboard or a screen reader?", "Yes. Every screen is tested with automated accessibility checks, and dragging has a keyboard alternative."],
] as const;

export default function Welcome() {
  return (
    <div className="min-h-dvh bg-bg text-fg">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:rounded-sm focus:bg-bg focus:px-3 focus:py-2">Skip to content</a>
      <header className="mx-auto flex h-16 w-full max-w-content-max items-center gap-4 px-4 sm:px-6">
        <Link href="/welcome" className="rounded-sm" aria-label={`${BRAND.name} home`}><Wordmark /></Link>
        <nav aria-label="Site" className="ml-auto flex items-center gap-1 sm:gap-3">
          <a href="#pricing" className="rounded-sm px-2 py-1 text-fg-muted hover:text-fg max-sm:hidden">Pricing</a>
          <a href="#faq" className="rounded-sm px-2 py-1 text-fg-muted hover:text-fg max-sm:hidden">Questions</a>
          <Link href="/login" className="rounded-sm px-2 py-1 text-fg-muted hover:text-fg">Sign in</Link>
          <Link href="/signup" className={buttonStyles({ variant: "primary", size: "sm" })}>Start free</Link>
        </nav>
      </header>

      <main id="main">
        <section aria-labelledby="hero-h" className="mx-auto w-full max-w-content-max px-4 pb-16 pt-10 sm:px-6 sm:pt-16">
          <div className="max-w-2xl">
            <h1 id="hero-h" className="text-display font-semibold tracking-tight sm:text-hero">The tracker that keeps up with your team.</h1>
            <p className="mt-4 text-lg text-fg-muted">Backlog, sprints and boards that open instantly and ask you to set up nothing first. Free for up to 10 people.</p>
            <div className="mt-6 flex flex-wrap items-center gap-4">
              <Link href="/signup" className={buttonStyles({ variant: "primary", size: "lg" })}>Start free</Link>
              <a href="#pricing" className="font-semibold text-fg-accent hover:underline">See pricing</a>
            </div>
          </div>
          <figure className="mt-10 overflow-hidden rounded-md border border-border shadow-card">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/screens/board.png" width={1440} height={900} className="block h-auto w-full"
              alt="A Plainsail sprint board: four columns (To do, In progress, In review, Done) with cards for a website team, each showing its summary, epic, priority, points and assignee." />
          </figure>
        </section>

        <section aria-labelledby="problem-h" className="bg-surface">
          <div className="mx-auto grid w-full max-w-content-max gap-8 px-4 py-14 sm:px-6 md:grid-cols-[1fr_2fr]">
            <h2 id="problem-h" className="text-2xl font-semibold tracking-tight">Trackers got heavy.</h2>
            <div className="grid gap-6 sm:grid-cols-2">
              <div>
                <h3 className="font-semibold">Heavy before you start</h3>
                <p className="mt-2 text-fg-muted">Big trackers ask you to choose project types, schemes, fields and workflows before anyone has written a task. New people get lost, and even happy users say it takes too many clicks.</p>
              </div>
              <div>
                <h3 className="font-semibold">Slow when you’re busy</h3>
                <p className="mt-2 text-fg-muted">Pages, boards and dialogs that make you wait add up. For a tool you open fifty times a day, a second is a long time.</p>
              </div>
            </div>
          </div>
        </section>

        <section aria-labelledby="how-h" className="mx-auto w-full max-w-content-max px-4 py-14 sm:px-6">
          <h2 id="how-h" className="text-2xl font-semibold tracking-tight">Three steps, and you’re planning</h2>
          <ol className="mt-6 grid gap-6 md:grid-cols-3">
            {steps.map(([t, b], i) => (
              <li key={t} className="rounded-md border border-border p-5">
                <span className="flex size-8 items-center justify-center rounded-full bg-accent-subtle font-semibold text-fg-accent" aria-hidden>{i + 1}</span>
                <h3 className="mt-3 font-semibold">{t}</h3>
                <p className="mt-1 text-fg-muted">{b}</p>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="features-h" className="bg-surface">
          <div className="mx-auto w-full max-w-content-max px-4 py-14 sm:px-6">
            <h2 id="features-h" className="text-2xl font-semibold tracking-tight">Built around what slows teams down</h2>
            <ul className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {features.map(({ Icon, title, body }) => (
                <li key={title} className="rounded-md bg-bg p-5 shadow-card">
                  <Icon className="size-6 text-fg-accent" aria-hidden />
                  <h3 className="mt-3 font-semibold">{title}</h3>
                  <p className="mt-1 text-fg-muted">{body}</p>
                </li>
              ))}
            </ul>
            <h3 className="mt-10 font-semibold">And everything a team expects</h3>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {parity.map((p) => <li key={p} className="flex items-center gap-2"><Check className="size-4 shrink-0 text-fg-success" aria-hidden />{p}</li>)}
            </ul>
          </div>
        </section>

        <section id="pricing" aria-labelledby="pricing-h" className="mx-auto w-full max-w-content-max scroll-mt-4 px-4 py-14 sm:px-6">
          <h2 id="pricing-h" className="text-2xl font-semibold tracking-tight">Simple pricing, per person</h2>
          <p className="mt-2 text-fg-muted">The same price at 3 people and at 300.</p>
          <div className="mt-6 grid gap-6 md:grid-cols-2">
            <div className="rounded-md border border-border p-6">
              <h3 className="text-lg font-semibold">Free</h3>
              <p className="text-fg-muted">For small teams getting started</p>
              <p className="mt-4"><span className="text-display font-semibold">$0</span> <span className="text-fg-muted">for up to 10 people</span></p>
              <ul className="mt-4 flex flex-col gap-2">
                <li className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-fg-success" aria-hidden />Every feature</li>
                <li className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-fg-success" aria-hidden />No card, no time limit</li>
              </ul>
              <Link href="/signup" className={buttonStyles({ variant: "secondary", className: "mt-6 w-full" })}>Start free</Link>
            </div>
            <div className="rounded-md border-2 border-accent p-6">
              <h3 className="text-lg font-semibold">Team</h3>
              <p className="text-fg-muted">For teams past 10 people</p>
              <p className="mt-4"><span className="text-display font-semibold">$8</span> <span className="text-fg-muted">per person per month</span></p>
              <p className="text-sm text-fg-muted">or $80 per person per year (2 months free)</p>
              <ul className="mt-4 flex flex-col gap-2">
                <li className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-fg-success" aria-hidden />Everything in Free, for any number of people</li>
                <li className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-fg-success" aria-hidden />14-day trial with no card; without one you’re back on Free</li>
                <li className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-fg-success" aria-hidden />Cancel in one click, keep the plan to the end of the period</li>
              </ul>
              <Link href="/signup" className={buttonStyles({ variant: "primary", className: "mt-6 w-full" })}>Start free, upgrade later</Link>
            </div>
          </div>
          <p className="mt-4 text-sm text-fg-muted">Prices in US dollars, before any sales tax. Each new person adds one seat for the rest of the billing period; seats drop when people leave.</p>
        </section>

        <section id="faq" aria-labelledby="faq-h" className="bg-surface">
          <div className="mx-auto w-full max-w-content-max scroll-mt-4 px-4 py-14 sm:px-6">
            <h2 id="faq-h" className="text-2xl font-semibold tracking-tight">Questions</h2>
            <div className="mt-6 grid gap-3 lg:grid-cols-2">
              {faqs.map(([q, a]) => (
                <details key={q} className="group rounded-md bg-bg p-4 shadow-card">
                  <summary className="cursor-pointer list-none rounded-sm font-semibold focus-visible:outline-2 focus-visible:outline-focus">{q}</summary>
                  <p className="mt-2 text-fg-muted">{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section aria-labelledby="cta-h" className="mx-auto w-full max-w-content-max px-4 py-16 text-center sm:px-6">
          <Mark size={48} className="mx-auto" />
          <h2 id="cta-h" className="mt-4 text-2xl font-semibold tracking-tight">Your next sprint could start in five minutes.</h2>
          <Link href="/signup" className={buttonStyles({ variant: "primary", size: "lg", className: "mt-6" })}>Start free</Link>
          <p className="mt-3 text-sm text-fg-muted">Free for up to 10 people. No card.</p>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex w-full max-w-content-max flex-wrap items-center gap-4 px-4 py-6 text-sm text-fg-muted sm:px-6">
          <span>© {BRAND.name}</span>
          <Link href="/legal/terms" className="hover:text-fg">Terms</Link>
          <Link href="/legal/privacy" className="hover:text-fg">Privacy</Link>
          <Link href="/login" className="ml-auto hover:text-fg">Sign in</Link>
        </div>
      </footer>
    </div>
  );
}
