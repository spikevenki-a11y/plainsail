import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

// Keeps the Supabase session fresh: reads the auth cookies, refreshes the token if it's close to
// expiring, and writes the new cookies onto the response. Authorisation still happens per query.
export async function proxy(request: NextRequest) {
  // Signed-out visitors to the root see the landing page (same URL); anyone with a session goes to the app.
  // A stale cookie just lands in the app, which sends them to sign in as before.
  if (request.nextUrl.pathname === "/" && !request.cookies.getAll().some((c) => c.name === "demo_uid" || /^sb-.*-auth-token/.test(c.name))) {
    return NextResponse.rewrite(new URL("/welcome", request.url));
  }
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_ANON_KEY) return NextResponse.next();
  let response = NextResponse.next({ request });
  const supabase = createServerClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, { ...options, httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" }));
      },
    },
  });
  await supabase.auth.getUser();
  return response;
}

export const config = {
  // skip static files, images and the Stripe webhook (raw body, no session)
  matcher: ["/((?!_next/static|_next/image|favicon.ico|api/webhooks|api/cron|api/health|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
