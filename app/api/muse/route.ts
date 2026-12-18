import { workspaceIdFrom } from "@/lib/workspace";
import { hash, storage } from "@/lib/media";
import { inspectVideo, museQuote, ratios, sizes } from "@/lib/muse";
import { MUSE } from "@/lib/models";
import { commitLiveJob, refundLiveJob } from "@/lib/billing-store";
import { quoteJob } from "@/lib/billing";
import { createHmac } from "node:crypto";
export const maxDuration = 300;
const fail = (error: string, status = 400) => Response.json({ error }, { status });
export async function POST(r: Request) {
  const w = await workspaceIdFrom(r);
  if ("error" in w) return fail(w.error, 401);
  const b = await r.json().catch(() => null);
  if (!b) return fail("Invalid request");
  const hosted = b.hosted === true;
  if (hosted && (process.env.ENABLE_HOSTED_MUSE !== "true" || !process.env.DATABASE_URL))
    return fail("Hosted Muse is off.", 403);
  const key = hosted ? process.env.META_API_KEY : r.headers.get("x-meta-key");
  if (!key) return fail("Enter your Meta key.");
  const sign = (id: string) =>
    createHmac("sha256", key)
      .update(JSON.stringify([w.id, id, hosted]))
      .digest("hex");
  const call = (path: string, body?: unknown) =>
    fetch("https://api.meta.ai/v1/" + path, {
      method: body ? "POST" : "GET",
      redirect: "error",
      headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
    });
  const job = crypto.randomUUID();
  let charged = false;
  try {
    const store = storage(w.id);
    if (b.id) {
      if (!/^[a-zA-Z0-9_-]{1,180}$/.test(b.id) || b.signature !== sign(b.id)) return fail("Unknown render.", 403);
      const path = "videos/" + b.id;
      const status = await call(path);
      if (!status.ok) return fail("Could not read render.", 502);
      const data = await status.json();
      if (data.status === "failed")
        return fail(
          data.error?.code === "content_policy_violation" ? "content_policy_violation" : "Meta render failed.",
        );
      if (data.status !== "completed") return Response.json({ status: data.status });
      const download = await call(path + "/content");
      if (!download.ok) return fail("Could not download render.", 502);
      return Response.json({ urls: [await store.save(Buffer.from(await download.arrayBuffer()), "mp4")] });
    }
    const { kind, count, prompt, ratio, size, images = [], videos = [], audios = [], previous } = b;
    const image = kind === "image";
    if (
      typeof prompt !== "string" ||
      !prompt.trim() ||
      prompt.length > 5000 ||
      ![images, videos, audios].every(Array.isArray) ||
      images.length > (image ? 10 : 20) ||
      videos.length > 5 ||
      audios.length > 5 ||
      (image ? videos.length || previous || audios.length || !sizes.includes(size) : !ratios.includes(ratio))
    )
      return fail("Check prompt, references and size.");
    const videoUrls = (await Promise.all(videos.map(store.get))) as string[];
    const prior = previous ? await store.get(previous) : null;
    const quote = museQuote(
      kind,
      count,
      await Promise.all(videoUrls.map(inspectVideo)),
      prior ? await inspectVideo(prior) : 0,
    );
    if (b.units !== quote.units) return fail("Input duration changed. Review your estimate.");
    const pics = await Promise.all(images.map(async (name: string) => ({ image_url: await store.get(name) })));
    const common = { prompt, safety_identifier: hash(w.id) };
    const body = image
      ? { ...common, model: MUSE.image, n: count, size, output_format: "png", ...(pics.length ? { images: pics } : {}) }
      : {
          ...common,
          model: MUSE.video,
          ratio,
          duration: count,
          resolution: "720p",
          ...(pics.length ? { reference_images: pics } : {}),
          ...(videoUrls.length ? { reference_videos: videoUrls.map((video_url) => ({ video_url })) } : {}),
          ...(prior ? { previous_video: { video_url: prior } } : {}),
          ...(audios.length
            ? {
                reference_audios: await Promise.all(
                  audios.map(async (name: string) => ({ audio_url: await store.get(name) })),
                ),
              }
            : {}),
        };
    if (hosted) {
      const settlement = await commitLiveJob(
        w.id,
        { ...quoteJob({ stages: ["ltx-2.5"] }), label: "Muse " + kind, credits: quote.credits },
        job,
      );
      if (!settlement.ok) return fail(settlement.error, 402);
      charged = true;
    }
    const result = await call(image ? (pics.length ? "images/edits" : "images/generations") : "videos", body);
    if (!result.ok && charged) await refundLiveJob(w.id, job);
    const data = await result.json();
    if (!result.ok)
      return fail(
        data.error?.code === "content_policy_violation"
          ? "content_policy_violation"
          : "Meta rejected the request. Check your key, balance and references.",
        422,
      );
    if (image)
      return Response.json({
        urls: await Promise.all(
          data.data.map((item: { b64_json: string }) => store.save(Buffer.from(item.b64_json, "base64"), "png")),
        ),
      });
    return Response.json({ id: data.id, signature: sign(data.id) });
  } catch {
    return fail("Muse request incomplete. Check storage and input format before retrying.", 502);
  }
}
