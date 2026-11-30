# Plainsail

A fast, simple tracker for software teams: backlog, sprints and boards that open instantly and ask you to set up nothing first.

Next.js 16 (App Router) · Postgres with row-level security (Supabase) · Stripe · Resend.

## Run it locally

```bash
npm install
cp .env.example .env.local      # fill in DATABASE_URL at least; see the comments in the file
npm run db:reset                # local database only: drops, migrates and seeds demo data
npm run dev
```

With `DEV_LOGIN=1` in `.env.local`, the sign-in page lists the demo people so you can sign in without email.
It is refused in production.

## Tests

| command | what it checks |
| --- | --- |
| `npm run test:db` | row-level security and roles: who can see and change what |
| `npm run test:e2e` | every flow in the browser, with an accessibility scan on each screen (needs `npm run build`) |
| `npm run db:seed-scale && npm run test:perf` | the speed budget on 20× the demo data |
| `npm run test:all` | database checks, backend checks and the browser suite |

## Brand

The name lives in `lib/brand.ts`, colours in `styles/tokens.json` (build with `replica/design/build_tokens.py`),
and the placeholder icon set comes from `scripts/make-brand-assets.py`. The brief for the final logo is in `replica/brand.md`.
