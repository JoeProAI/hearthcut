import { directionError } from "@/lib/shot-direction";
import { createHash } from "node:crypto";
import { validJob, museBody, type MuseInput } from "@/lib/openrouter";

export const maxDuration = 300;
const root = "https://api.meta.ai/v1/";
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const fail = (status: number) => Response.json({ error: "Meta request unavailable" }, { status, headers });

function build(input: MuseInput, safety_identifier: string) {
  const { images, videos, audios, previous, count, prompt } = input;
  if (![images, videos, audios].every(Array.isArray) ||
      [...images, ...videos, ...audios, ...(previous ? [previous] : [])].some(
        (url) => typeof url !== "string" || !/^(https:\/\/|data:image\/(jpeg|png|webp);base64,)/.test(url)
      )) throw Error("Invalid reference");
  museBody(input); // Same validation envelope as the OpenRouter editor.
  const base = { prompt, safety_identifier };
  const refs = images.map((image_url) => ({ image_url }));
  if (input.kind === "image") return {
    path: images.length ? "images/edits" : "images/generations",
    body: { ...base, model: "muse-image-2.0", n: count, size: input.size, output_format: "png",
      ...(images.length ? { images: refs } : {}) },
  };
  return {
    path: "videos",
    body: { ...base, model: "muse-video-2.0", duration: count, ratio: input.ratio, resolution: "720p",
      ...(images.length ? { reference_images: refs } : {}),
      ...(audios.length ? { reference_audios: audios.map((audio_url) => ({ audio_url })) } : {}),
      ...(videos.length ? { reference_videos: videos.map((video_url) => ({ video_url })) } : {}),
      ...(previous ? { previous_video: { video_url: previous } } : {}) },
  };
}

// User credentials exist for one request only. Never serialize upstream errors or follow redirects.
export async function POST(req: Request) {
  const key = req.headers.get("x-meta-key")?.trim();
  if (!key || !/^[!-~]{12,512}$/.test(key) || key.startsWith("sk-or-") ||
      req.headers.get("origin") !== new URL(req.url).origin ||
      req.headers.get("content-type") !== "application/json") return fail(403);
  const data = await req.json().catch(() => null);
  if (!data) return fail(400);
  let path: string, payload: unknown;
  if (data.op === "check") path = "videos?limit=1";
  else if (data.op === "submit") {
    const problem = typeof data.input?.prompt === "string" && directionError(data.input.prompt);
    if (problem) return Response.json({ error: problem }, { status: 400, headers });
    try {
      const submit = build(data.input, createHash("sha256").update("studio-muse:" + key).digest("hex"));
      path = submit.path;
      payload = submit.body;
    } catch { return fail(400); }
  } else if ((data.op === "poll" || data.op === "content") && validJob(data.id)) {
    path = "videos/" + data.id + (data.op === "content" ? "/content" : "");
  } else return fail(400);
  try {
    const result = await fetch(root + path, {
      method: payload ? "POST" : "GET", cache: "no-store", redirect: "error", signal: req.signal,
      headers: { Authorization: "Bearer " + key, ...(payload ? { "Content-Type": "application/json" } : {}) },
      body: payload ? JSON.stringify(payload) : undefined,
    });
    if (!result.ok || data.op === "check") {
      await result.body?.cancel();
      return result.ok ? Response.json({ ok: true }, { headers }) : fail(result.status >= 400 ? result.status : 502);
    }
    return new Response(result.body, {
      headers: { ...headers, "Content-Type": data.op === "content" ? "video/mp4" : "application/json" },
    });
  } catch { return fail(502); }
}
