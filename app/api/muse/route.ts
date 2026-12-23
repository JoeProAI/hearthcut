import { directionError } from "@/lib/shot-direction";
import { allowedSample } from "@/lib/invites";
import { ipKey } from "@/lib/crew";
import { reserveSample, crewStatus } from "@/lib/billing-store";
import { hostedReady } from "@/lib/studio-access";
import { workspaceIdFrom } from "@/lib/workspace";
import { storage } from "@/lib/media";
import { inspectVideo, museQuote } from "@/lib/muse";
import { router, validJob, museBody, rejectedRender, imageBytes } from "@/lib/openrouter";
import { commitLiveJob, refundLiveJob, reserveOwnerRun } from "@/lib/billing-store";
import { quoteJob } from "@/lib/billing";
import { createHmac } from "node:crypto";
export const maxDuration = 300;
const fail = (error: string, status = 400) => Response.json({ error }, { status });
export async function POST(r: Request) {
  const key = process.env.OPENROUTER_API_KEY;
  if (
    (process.env.ENABLE_HOSTED_MUSE !== "true" && process.env.ENABLE_TEAM_MUSE !== "true" && process.env.ENABLE_X_CREW !== "true") ||
    !key ||
    !(process.env.NEON_DATABASE_URL || process.env.DATABASE_URL) ||
    r.headers.get("origin") !== new URL(r.url).origin ||
    r.headers.has("x-meta-key") ||
    r.headers.has("authorization")
  )
    return fail("Hosted Muse is unavailable.", 403);
  const w = await workspaceIdFrom(r);
  if ("error" in w || !w.person) return fail("Sign in to generate with Studio.", 401);
  const crew = !w.owner && process.env.ENABLE_X_CREW === "true" ? await crewStatus(w.id) : null;
  if (!hostedReady(w.owner === true, process.env, !!crew)) return fail("Studio generation is unavailable.", 403);
  const b = await r.json().catch(() => null);
  if (b?.hosted !== true) return fail("Use a personal key directly with OpenRouter.", 403);
  const client = router(key);
  const sign = (id: string, job: string) =>
    createHmac("sha256", key)
      .update(JSON.stringify(["studio-muse", w.id, id, job]))
      .digest("hex");
  let pendingDebit: string | undefined;
  try {
    const store = storage(w.id);
    if (b.id) {
      if (!validJob(b.id) || !validJob(b.job) || b.signature !== sign(b.id, b.job))
        return fail("Unknown render.", 403);
      const poll = await client.poll(b.id);
      const data = await poll.json().catch(() => null);
      if (rejectedRender(poll.status, data)) {
        await refundLiveJob(w.id, b.job);
        return fail("Render failed. Any Studio credits spent were returned.", 422);
      }
      if (!poll.ok || typeof data?.status !== "string") return fail("Could not read render.", 502);
      const { status } = data;
      if (status !== "completed") return Response.json({ status });
      const download = await client.content(b.id);
      if (!download.ok) return fail("Could not download result.", 502);
      return Response.json({ urls: [await store.save(Buffer.from(await download.arrayBuffer()), "mp4")] });
    }
    const { kind, count, prompt, ratio, size, images = [], videos = [], audios = [], previous } = b;
    if (
      !["image", "video"].includes(kind) ||
      typeof prompt !== "string" ||
      !Number.isInteger(b.credits) ||
      ![images, videos, audios].every(Array.isArray) ||
      images.length > 20 ||
      videos.length > 5 ||
      audios.length > 5 ||
      images.some((n: string) => !/[.](png|jpg|webp)$/.test(n)) ||
      audios.some((n: string) => !/[.](wav|mp3|m4a)$/.test(n)) ||
      [...videos, ...(previous ? [previous] : [])].some((n) => !/[.](mp4|mov)$/.test(n))
    )
      return fail("Check your inputs.");
    const problem = directionError(prompt);
    if (problem) return fail(problem);
    const isSample = b.sample === true;
    if (isSample && (!crew || !allowedSample(kind, count,
        images.length + videos.length + audios.length + (previous ? 1 : 0))))
      return fail("Try one image or up to five seconds of video from text. Use your own key for references.", 403);
    if (!isSample && !w.owner && !hostedReady(false, process.env, false))
      return fail("Select your personal key for additional Muse renders.", 403);
    const sources = await Promise.all<string>(videos.map(store.get));
    const prior = previous ? await store.get(previous) : undefined;
    const quote = museQuote(
      kind,
      count,
      await Promise.all(sources.map(inspectVideo)),
      prior ? await inspectVideo(prior) : 0,
    );
    if (b.units !== quote.units || b.credits !== (w.owner || isSample ? 0 : quote.credits))
      return fail("Estimate changed. Check your inputs.");
    const body = museBody({
      kind,
      count,
      prompt,
      ratio,
      size,
      images: await Promise.all(images.map(store.get)),
      audios: await Promise.all(audios.map(store.get)),
      videos: sources,
      previous: prior,
    });
    const job = crypto.randomUUID();
    const settled = isSample
      ? await reserveSample(w.id, kind, job, ipKey(r))
      : w.owner
      ? await reserveOwnerRun(w, job, "Muse " + kind, quote.credits, b.credits)
      : await commitLiveJob(
          w.id,
          {
            ...quoteJob({ stages: ["ltx-2.5"] }),
            freeEligible: false,
            label: "Muse " + kind,
            credits: quote.credits,
          },
          job,
          quote.credits,
        );
    if (!settled.ok) return fail(settled.error, "limited" in settled && settled.limited ? 429 : 402);
    pendingDebit = job;
    const result = await client.submit(kind, body);
    if (!result.ok) {
      await refundLiveJob(w.id, job);
      return fail("OpenRouter declined the request. Any Studio credits spent were returned.", 422);
    }
    const data = await result.json();
    if (kind === "image")
      return Response.json({
        urls: await Promise.all(
          imageBytes(data, count).map((value) => store.save(Buffer.from(value, "base64"), "png")),
        ),
      });
    if (!validJob(data.id)) throw Error();
    return Response.json({ id: data.id, job, signature: sign(data.id, job) });
  } catch {
    // No image or signed video handle was delivered. Refund once, never resubmit.
    if (pendingDebit) {
      try {
        await refundLiveJob(w.id, pendingDebit, true);
        return fail("Muse could not deliver the result. Any Studio credits spent were returned.", 502);
      } catch {
        return fail("Check your credit history before retrying. Reference " + pendingDebit, 503);
      }
    }
    return fail("Muse request incomplete. Check your credit history before retrying.", 502);
  }
}
