import { NextResponse, type NextRequest } from "next/server";
import * as data from "@/lib/data";
import { currentUserId } from "@/lib/session";
import { downloadUrlOrStream, isImage } from "@/lib/storage";

// Every download is checked against the reader's access (RLS) first.
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new NextResponse("not found", { status: 404 });
  const uid = await currentUserId();
  if (!uid) return new NextResponse("sign in first", { status: 401 });
  const a = await data.getAttachment(uid, id);
  if (!a) return new NextResponse("not found", { status: 404 });
  const inline = isImage(a.mimeType) && req.nextUrl.searchParams.get("download") !== "1";
  const r = await downloadUrlOrStream(a.storagePath, a.filename, inline);
  if ("redirect" in r) return NextResponse.redirect(r.redirect, 302);
  const ascii = a.filename.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return new NextResponse(new Uint8Array(r.stream), {
    headers: {
      "content-type": a.mimeType,
      "content-disposition": `${inline ? "inline" : "attachment"}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(a.filename)}`,
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
      "cache-control": "private, max-age=300",
    },
  });
}
