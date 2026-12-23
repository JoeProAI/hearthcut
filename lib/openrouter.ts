import { directionError } from "./shot-direction";
import { MUSE } from "./models";
import { ratios, sizes } from "./muse";

export type MuseInput = {
  kind: "video" | "image";
  prompt: string;
  count: number;
  ratio: string;
  size: string;
  images: string[];
  videos: string[];
  audios: string[];
  previous?: string;
};
export function museBody(input: MuseInput) {
  const { kind, prompt, count, ratio, size, images, videos, audios, previous } = input;
  const error = typeof prompt === "string" ? directionError(prompt) : "Add a description to continue.";
  if (error) throw Error(error);
  const image = kind === "image";
  if (
    !Number.isInteger(count) ||
    (image
      ? count < 1 || count > 10 || !sizes.includes(size) || videos.length || audios.length || previous
      : kind !== "video" || !ratios.includes(ratio) || count < 4 || count > 30) ||
    images.length > (image ? 10 : 20) ||
    videos.length > 5 ||
    audios.length > 5 ||
    (previous && videos.length)
  )
    throw Error("Check prompt, duration and references. Use one video for an extension.");
  const references = [
    ...images.map((url) => ({ type: "image_url", image_url: { url } })),
    ...(previous ? [previous] : videos).map((url) => ({ type: "video_url", video_url: { url } })),
    ...audios.map((url) => ({ type: "audio_url", audio_url: { url } })),
  ];
  const base = { model: MUSE[kind], prompt, ...(references.length ? { input_references: references } : {}) };
  if (image)
    return {
      ...base,
      n: count,
      aspect_ratio: size === "2048x1152" ? "16:9" : size === "1152x2048" ? "9:16" : "1:1",
      resolution: size === "1024x1024" ? "1K" : "2K",
      output_format: "png",
      response_format: "b64_json",
    };
  return {
    ...base,
    task: previous ? "extend" : "generate",
    duration: count,
    ...(!previous ? { aspect_ratio: ratio, resolution: "720p" } : {}),
  };
}

export const validJob = (id: unknown): id is string => typeof id === "string" && /^[a-zA-Z0-9_-]{1,180}$/.test(id);
export const terminalFailure = (status: string) => ["failed", "cancelled", "expired"].includes(status);
const root = "https://openrouter.ai/api/v1/";
export function router(key: string, signal?: AbortSignal) {
  // Never forward Authorization to a URL from a response, including redirects.
  const call = (path: string, body?: unknown) =>
    fetch(root + path, {
      method: body ? "POST" : "GET",
      redirect: "error",
      cache: "no-store",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal,
      headers: { Authorization: "Bearer " + key, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  const path = (id: string) => {
    if (!validJob(id)) throw Error("Invalid render ID.");
    return "videos/" + id;
  };
  return {
    check: () => call("key"),
    submit: (kind: MuseInput["kind"], body: ReturnType<typeof museBody>) =>
      call(kind === "image" ? "images" : "videos", body),
    poll: (id: string) => call(path(id)),
    content: (id: string) => call(path(id) + "/content?index=0"),
  };
}
export function rejection(status: number) {
  if (status === 401 || status === 403) return "OpenRouter denied access. Check key and model permissions.";
  if (status === 402) return "Check your OpenRouter balance or key limit.";
  if (status === 429) return "OpenRouter is busy. Wait before retrying.";
  return "OpenRouter request incomplete. Check activity before retrying.";
}
export function imageBytes(data: { data?: { b64_json?: string }[] }, count: number, provider = "OpenRouter") {
  if (!Array.isArray(data.data) || data.data.length !== count)
    throw Error("Unexpected image count. Check " + provider + " activity.");
  return data.data.map((item) => {
    const value = item.b64_json;
    if (typeof value !== "string" || !value.startsWith("iVBORw0KGgo")) throw Error("Expected a PNG from " + provider + ".");
    return value;
  });
}

export function metaClient(key: string, signal: AbortSignal) {
  const call = (op: string, data: object = {}) => fetch("/api/meta", {
    method: "POST", cache: "no-store", credentials: "omit", redirect: "error", referrerPolicy: "no-referrer",
    headers: { "Content-Type": "application/json", "x-meta-key": key }, signal,
    body: JSON.stringify({ op, ...data }),
  });
  return {
    check: () => call("check"),
    submit: (input: MuseInput) => call("submit", { input }),
    poll: (id: string) => call("poll", { id }),
    content: (id: string) => call("content", { id }),
  };
}

export async function personalMuse(key: string, input: MuseInput, signal: AbortSignal, progress: (s: string) => void, meta = false) {
  const provider = meta ? "Meta" : "OpenRouter";
  const error = (status: number) => rejection(status).replace("OpenRouter", provider);
  const direct = router(key, signal);
  const client = meta ? metaClient(key, signal) : direct;
  const body = museBody(input);
  const initial = meta ? await metaClient(key, signal).submit(input) : await direct.submit(input.kind, body);
  if (!initial.ok) throw Error(error(initial.status));
  const data = await initial.json();
  if (input.kind === "image")
    return imageBytes(data, input.count, provider).map(
      (value) => new Blob([Uint8Array.from(atob(value), (c) => c.charCodeAt(0))], { type: "image/png" }),
    );
  const id = data.id;
  if (!validJob(id)) throw Error("Missing render ID. Check " + provider + " activity.");
  for (let i = 0; i < 180; i++) {
    signal.throwIfAborted();
    const poll = await client.poll(id);
    if (!poll.ok) throw Error(error(poll.status));
    const { status } = await poll.json();
    if (terminalFailure(status)) throw Error(provider + " could not finish this video.");
    if (status === "completed") {
      const result = await client.content(id);
      if (!result.ok) throw Error(error(result.status));
      return [await result.blob()];
    }
    progress(provider + " · " + (status === "pending" ? "Queued" : "Rendering"));
    await new Promise((resolve) => setTimeout(resolve, 4000));
  }
  throw Error("Still processing. Check " + provider + " activity before retrying.");
}

export function rejectedRender(http: number, data?: { status?: string; error?: { code?: string } } | null) {
  const ok = http >= 200 && http < 300;
  if (ok && terminalFailure(data?.status ?? "")) return true;
  return (ok || http === 400 || http === 422) && data?.status !== "completed" &&
    (data?.error?.code === "content_policy_violation" || data?.status === "content_policy_violation");
}
