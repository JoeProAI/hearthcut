import { NextResponse } from "next/server";
import { allowBurst } from "@/lib/limits";
import { storage } from "@/lib/media";
import { songStorageReady } from "@/lib/song-media";
import { MAX_AUDIO_BYTES } from "@/lib/song-video";
import { workspaceIdFrom } from "@/lib/workspace";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  if (origin === new URL(request.url).origin) return true;
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
  const proto = request.headers.get("x-forwarded-proto") || new URL(request.url).protocol.replace(":", "");
  return !!host && origin === `${proto}://${host}`;
}

export async function POST(request: Request) {
  if (!sameOrigin(request) || !request.headers.get("content-type")?.startsWith("application/json")) {
    return NextResponse.json({ error: "Invalid upload request." }, { status: 403 });
  }
  if (!songStorageReady()) {
    return NextResponse.json({ mode: "client" }, { headers: { "Cache-Control": "no-store" } });
  }
  const workspace = await workspaceIdFrom(request);
  const key = "id" in workspace ? workspace.id : request.headers.get("x-vercel-forwarded-for") || "song-anon";
  if (!(await allowBurst("render", "song-upload:" + key, 6))) {
    return NextResponse.json({ error: "Wait a minute before another song upload." }, { status: 429 });
  }
  const body = (await request.json().catch(() => null)) as { ext?: unknown; size?: unknown } | null;
  const ext = typeof body?.ext === "string" ? body.ext.toLowerCase() : "";
  const size = typeof body?.size === "number" ? body.size : NaN;
  if (!["mp3", "wav", "m4a"].includes(ext) || !Number.isSafeInteger(size) || size < 1 || size > MAX_AUDIO_BYTES) {
    return NextResponse.json({ error: "Upload an MP3, WAV or M4A file up to 25 MB." }, { status: 400 });
  }
  try {
    const owner = "id" in workspace ? workspace.id : "song-intake";
    const name = crypto.randomUUID() + "." + ext;
    const store = storage(owner);
    const [url, read] = await Promise.all([store.put(name, size), store.get(name)]);
    return NextResponse.json({ mode: "r2", name, url, read, workspace: owner }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Check studio storage and media format." }, { status: 400 });
  }
}
