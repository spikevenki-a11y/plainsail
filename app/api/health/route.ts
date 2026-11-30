import { NextResponse } from "next/server";
import { connection } from "next/server";
import { asService } from "@/lib/data/db";

// For uptime monitors: 200 when the app can reach the database, 503 when it can't.
// Says nothing else about the system.
export async function GET() {
  await connection();
  try {
    await asService((tx) => tx`select 1`);
    return NextResponse.json({ ok: true }, { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ ok: false }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}
