// Browser errors go to Sentry only when NEXT_PUBLIC_SENTRY_DSN is set at build time.
// The SDK is loaded after the page, so it never counts against the board's JavaScript budget.
// No replay, no tracing, no user info, cookies, headers, bodies or query strings.
const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
if (dsn) {
  void import("@sentry/nextjs").then((Sentry) =>
    Sentry.init({
      dsn,
      environment: process.env.NEXT_PUBLIC_VERCEL_ENV ?? process.env.NODE_ENV,
      dataCollection: { userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false },
      tracesSampleRate: 0,
    }),
  );
}
