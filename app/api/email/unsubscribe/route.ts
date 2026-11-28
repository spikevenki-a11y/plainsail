import { NextResponse, type NextRequest } from "next/server";
import * as data from "@/lib/data";
import { verifyUnsubscribe } from "@/lib/tokens";

// One-click unsubscribe (RFC 8058): mail clients POST; people clicking the link GET.
async function handle(req: NextRequest) {
  const userId = verifyUnsubscribe(req.nextUrl.searchParams.get("t") ?? "");
  if (!userId) return new NextResponse("This unsubscribe link isn’t valid.", { status: 400 });
  await data.setEmailNotifications(userId, false);
  return userId;
}
export async function POST(req: NextRequest) {
  const r = await handle(req);
  return typeof r === "string" ? new NextResponse(null, { status: 204 }) : r;
}
export async function GET(req: NextRequest) {
  const r = await handle(req);
  if (typeof r !== "string") return r;
  return new NextResponse(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Unsubscribed</title>
<body style="font-family:system-ui,sans-serif;max-width:480px;margin:15vh auto;padding:0 16px;line-height:1.5">
<h1 style="font-size:20px">You won’t get notification emails any more</h1><p>You’ll still see updates in the app. You can turn emails back on in Account settings.</p><p><a href="/account">Account settings</a></p>`,
    { headers: { "content-type": "text/html; charset=utf-8" } });
}
