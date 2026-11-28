import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { jobs } from "@/lib/data/jobs";

// Vercel Cron calls these with "Authorization: Bearer $CRON_SECRET" (schedules in vercel.json).
export async function GET(req: NextRequest, { params }: { params: Promise<{ job: string }> }) {
  const secret = process.env.CRON_SECRET;
  const given = req.headers.get("authorization") ?? "";
  const want = `Bearer ${secret}`;
  if (!secret || given.length !== want.length || !timingSafeEqual(Buffer.from(given), Buffer.from(want))) return new NextResponse("unauthorized", { status: 401 });
  const { job } = await params;
  const fn = jobs[job as keyof typeof jobs];
  if (!fn) return new NextResponse("unknown job", { status: 404 });
  const started = Date.now();
  try {
    const result = await fn();
    return NextResponse.json({ job, ok: true, ms: Date.now() - started, ...result });
  } catch (e) {
    console.error(`[cron] ${job} failed`, (e as Error).message);
    return NextResponse.json({ job, ok: false, error: "failed" }, { status: 500 });
  }
}
