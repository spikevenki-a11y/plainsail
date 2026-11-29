import { NextResponse, type NextRequest } from "next/server";
import { verifyUploadToken, writeLocal, storageDriver } from "@/lib/storage";

// Local storage driver only: the browser PUTs the file here with a short-lived signed token.
// (With Supabase, browsers upload straight to Storage and this route isn't used.)
export async function PUT(req: NextRequest) {
  if (storageDriver() !== "local") return new NextResponse("not found", { status: 404 });
  const t = verifyUploadToken(req.nextUrl.searchParams.get("token") ?? "");
  if (!t) return new NextResponse("upload link expired or invalid", { status: 403 });
  if ((req.headers.get("content-type") ?? "").split(";")[0] !== t.mime) return new NextResponse("wrong file type", { status: 415 });
  const chunks: Uint8Array[] = []; let total = 0;
  const reader = req.body?.getReader();
  if (!reader) return new NextResponse("empty", { status: 400 });
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > t.size) return new NextResponse("file larger than declared", { status: 413 });
    chunks.push(value);
  }
  if (total !== t.size) return new NextResponse("file size doesn't match", { status: 400 });
  writeLocal(t.key, Buffer.concat(chunks));
  return new NextResponse(null, { status: 204 });
}
