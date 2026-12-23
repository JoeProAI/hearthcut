import { NextResponse } from "next/server";
import { allowBurst } from "@/lib/limits";
import { fetchSunoAudio, SUNO_LOCKED_MESSAGE } from "@/lib/song-audio";
import { looksLikeAudio } from "@/lib/song-decode";
import { putSongObject, songObjectUrl } from "@/lib/song-media";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { sunoUrl?: unknown } | null;
  if (typeof body?.sunoUrl !== "string" || !body.sunoUrl.trim()) {
    return NextResponse.json({ error: "Paste a Suno song or CDN URL." }, { status: 400 });
  }
  const key = request.headers.get("x-vercel-forwarded-for") || "song-anon";
  if (!(await allowBurst("render", "song-suno:" + key, 4))) {
    return NextResponse.json({ error: "Wait a minute before another Suno import." }, { status: 429 });
  }
  try {
    const fetched = await fetchSunoAudio(body.sunoUrl.trim());
    if (!looksLikeAudio(fetched.bytes)) {
      return NextResponse.json({ error: SUNO_LOCKED_MESSAGE }, { status: 422 });
    }
    const jobId = crypto.randomUUID();
    const name = crypto.randomUUID() + ".mp3";
    await putSongObject(jobId, name, Buffer.from(fetched.bytes), "audio/mpeg");
    const read = await songObjectUrl(jobId, name);
    if (read) {
      return NextResponse.json({ jobId, audioName: name, read, label: fetched.label });
    }
    if (fetched.bytes.byteLength > 3.5 * 1024 * 1024) {
      return NextResponse.json({ error: "Configure studio storage to import Suno tracks over 3.5 MB." }, { status: 413 });
    }
    return NextResponse.json({
      jobId,
      audioName: name,
      audioBase64: Buffer.from(fetched.bytes).toString("base64"),
      label: fetched.label,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : SUNO_LOCKED_MESSAGE;
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
