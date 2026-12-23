import { NextResponse } from "next/server";
import { allowBurst } from "@/lib/limits";
import { fetchSunoAudio, SUNO_LOCKED_MESSAGE } from "@/lib/song-audio";
import { looksLikeAudio } from "@/lib/song-decode";
import { putSongIntake, songIntakeUrl, sweepExpiredSongAudio } from "@/lib/song-media";
import { attachSongCookie, songOwnerFrom } from "@/lib/song-session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  const owner = await songOwnerFrom(request, true);
  await sweepExpiredSongAudio();
  const body = (await request.json().catch(() => null)) as { sunoUrl?: unknown } | null;
  if (typeof body?.sunoUrl !== "string" || !body.sunoUrl.trim()) {
    return attachSongCookie(NextResponse.json({ error: "Paste a Suno song or CDN URL." }, { status: 400 }), owner);
  }
  const key = owner?.id || request.headers.get("x-vercel-forwarded-for") || "song-anon";
  if (!(await allowBurst("render", "song-suno:" + key, 4))) {
    return attachSongCookie(NextResponse.json({ error: "Wait a minute before another Suno import." }, { status: 429 }), owner);
  }
  try {
    const fetched = await fetchSunoAudio(body.sunoUrl.trim());
    if (!looksLikeAudio(fetched.bytes)) {
      return attachSongCookie(NextResponse.json({ error: SUNO_LOCKED_MESSAGE }, { status: 422 }), owner);
    }
    const jobId = crypto.randomUUID();
    const name = crypto.randomUUID() + ".mp3";
    await putSongIntake(owner!.id, name, Buffer.from(fetched.bytes), "audio/mpeg", jobId);
    const read = await songIntakeUrl(owner!.id, name);
    if (read) {
      return attachSongCookie(NextResponse.json({ jobId, audioName: name, read, label: fetched.label }), owner);
    }
    if (fetched.bytes.byteLength > 3.5 * 1024 * 1024) {
      return attachSongCookie(
        NextResponse.json({ error: "Configure studio storage to import Suno tracks over 3.5 MB." }, { status: 413 }),
        owner,
      );
    }
    return attachSongCookie(
      NextResponse.json({
        jobId,
        audioName: name,
        audioBase64: Buffer.from(fetched.bytes).toString("base64"),
        label: fetched.label,
      }),
      owner,
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : SUNO_LOCKED_MESSAGE;
    return attachSongCookie(NextResponse.json({ error: message }, { status: 400 }), owner);
  }
}
