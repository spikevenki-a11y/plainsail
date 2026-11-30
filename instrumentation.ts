import * as Sentry from "@sentry/nextjs";

// Error tracking is off unless SENTRY_DSN is set. No personal data, no session replay.
export async function register() {
  const dsn = process.env.SENTRY_DSN;
  if (!dsn) return;
  Sentry.init({
    dsn,
    environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV,
    dataCollection: { userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false },
    tracesSampleRate: 0.05,
  });
}

export const onRequestError = Sentry.captureRequestError;
