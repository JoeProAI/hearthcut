import { directionError, LTX_LENGTH_ERROR } from "@/lib/shot-direction";
import { after } from "next/server";
import { allowBurst } from "@/lib/limits";
import { beginRender, finishRender } from "@/lib/renders";
import { generationAvailability, generationCost, isCreation, validCreation } from "@/lib/generation";
import { shotAvailability } from "@/lib/shot-config";
import { ipKey } from "@/lib/crew";
import { readFile } from "node:fs/promises";
import { workspaceIdFrom } from "@/lib/workspace";
import { storage } from "@/lib/media";
import { shots, shotQuote } from "@/lib/shots";
import {
  settlePilot,
  commitGeneration,
  commitLiveJob,
  refundLiveJob,
  reserveOwnerRun,
} from "@/lib/billing-store";
import { runStudioJob } from "@/lib/warm-worker";
import { resolveCreditCap } from "@/lib/cap";
import { GPU_CLASSES } from "@/lib/models";
export const maxDuration = 800;
const fail = (error: string, status = 400) => Response.json({ error }, { status });
export async function POST(r: Request) {
  const available = shotAvailability();
  const create = generationAvailability();
  if (!available.shots && !available.comfy && !create.createImage && !create.createVideo)
    return fail("Shot rendering is unavailable.", 409);
  const body = await r.json().catch(() => null);
  if (!body || typeof body !== "object") return fail("Invalid request.");
  const { action, hd, seconds, prompt, sources, cap, expected, comfy = false } = body;
  const creation = isCreation(action) ? action : null;
  const still = creation === "TextImage";
  const finishing = ["RIFE", "SeedVR2", "FlashVSR"].includes(action);
  if (typeof prompt === "string" && (!finishing || prompt.length)) {
    const problem = directionError(prompt);
    if (problem) return fail(problem);
  }
  if (creation) {
    if (!validCreation(body)) return fail("Check the prompt, format and credit quote.");
    if (!(still ? create.createImage : create.createVideo)) return fail("Generation is disabled.", 409);
  } else {
    if (typeof comfy !== "boolean" || (comfy && action !== "RIFE" && action !== "SeedVR2"))
      return fail("Choose Smooth or Upscale.");
    if (comfy ? !available.comfy : !available.shots) return fail("This shot tool is unavailable.", 409);
  }
  const image = (comfy ? process.env.STUDIO_COMFY_IMAGE : process.env.HEARTHCUT_GPU_IMAGE)!;
  const w = await workspaceIdFrom(r);
  if ("error" in w) return fail(w.error, 401);
  if (creation && !w.person) return fail("Sign in before generating.", 401);
  if (!Array.isArray(sources)) return fail("Invalid sources.");
  if (
    !creation &&
    (!shots.includes(action) ||
      typeof hd !== "boolean" ||
      !Number.isFinite(seconds) ||
      seconds <= 0 ||
      seconds > 5 ||
      typeof prompt !== "string" ||
      !Array.isArray(sources) ||
      sources.length !== (action === "Bridge" ? 2 : 1))
  )
    return fail("Invalid shot.");
  if (action === "FlashVSR" && !available.flashVsr)
    return fail("FlashVSR is unavailable.", 409);
  const base = shotQuote(creation ? "Retake" : action, hd);
  const spec = {
    ...base,
    quote: { ...base.quote, label: String(base.quote.label) },
  };
  if (creation) {
    spec.quote.credits = generationCost[creation];
    spec.quote.label = still ? "Create image" : creation === "ImageVideo" ? "Animate image" : "Create video";
  }
  if (!creation && !spec.finish && (!prompt.trim() || seconds < 2 || !Number.isInteger(seconds)))
    return fail("Choose 2 to 5 seconds and describe the shot.");
  if (
    sources.some(
      (s) =>
        !s ||
        !Number.isFinite(s.start) ||
        !Number.isFinite(s.end) ||
        s.start < 0 ||
        s.end <= s.start ||
        s.end > 86400,
    )
  )
    return fail("Invalid trim.");
  if (action === "Retake" && sources[0].end - sources[0].start > 5.001)
    return fail("Split a 2 to 5 second beat first.");
  if (spec.finish && Math.abs(sources[0].end - sources[0].start - seconds) > 0.001)
    return fail("Trim to five seconds or less.");
  const gpu = GPU_CLASSES.find((g) => g.id === "rtx-pro-6000")!;
  // Conservative launch budgets pending measurements for new generation modes.
  const runtimeSec = creation ? (still ? 300 : 360) : Math.ceil(spec.seconds + (comfy ? 165 : 100)),
    costUsd = runtimeSec * gpu.usdPerSecond,
    creditCapUsd = resolveCreditCap(cap);
  if (costUsd > creditCapUsd) return fail("This render exceeds the spending limit.", 422);
  if (!Number.isInteger(expected) || expected < 0) return fail("Review the quote.");
  if (expected === 0 && !w.person) return fail("Sign in to use Launch Crew credits.", 401);
  if (w.owner && expected !== 0) return fail("Review your owner quote.", 409);
  if (!w.owner && body.ownerQuote === true) return fail("Owner access changed. Review your quote.", 409);
  const crewIp = !w.owner && expected === 0 ? ipKey(r) : undefined;
  if (!creation && crewIp === null) return fail("Free renders require a verified network address.", 403);
  if (crewIp && !(await allowBurst("render", w.id, 5)))
    return fail("Please wait a minute before another free render.", 429);
  const store = storage(w.id);
  const inputs = await Promise.all(
    sources.map(async (s) => ({
      start: s.start,
      end: s.end,
      url: await store.get(s.name),
    })),
  );
  if (
    !(
      await Promise.all(sources.map((s) => store.exists(s.name, creation ? 10 * 1024 * 1024 : Infinity)))
    ).every(Boolean)
  )
    return fail(creation ? "Upload an image up to 10 MB." : "Upload incomplete.");
  const workerSource = await readFile(process.cwd() + "/worker/shot.py", "utf8");
  const id = crypto.randomUUID(),
    output = id + (still ? ".png" : ".mp4"),
    checkpoint = crypto.randomUUID() + ".mp4";
  const debit = w.owner
    ? await reserveOwnerRun(w, id, action, spec.quote.credits, expected)
    : creation && expected === 0
      ? await commitGeneration(w.id, still ? "images" : "videos", id, crewIp)
      : await commitLiveJob(w.id, spec.quote, id, expected, crewIp ?? undefined);
  if (!debit.ok) return fail(debit.error, debit.limited ? 429 : 402);
  const workspace = w.id,
    mark = debit.watermark;
  const background = process.env.ENABLE_BACKGROUND_RENDERS === "true";
  if (background) {
    try {
      await beginRender(workspace, id, action, output);
    } catch {
      await refundLiveJob(workspace, id);
      return fail("Could not start render. Check your balance.", 503);
    }
    after(async () => {
      const response = await run();
      await finishRender(workspace, id, response.ok, response.status === 422);
    });
    return Response.json({ jobId: id }, { status: 202 });
  }
  return run();
  async function run() {
    let created = false;
    try {
      const started = Date.now();
      let retried = false;
      for (let attempt = 0; attempt < 2; attempt++) {
        const jobJson = JSON.stringify({
          comfy,
          action,
          hd,
          seconds,
          prompt,
          inputs,
          mark,
          put: await store.put(output),
          save: await store.put(checkpoint),
          resume: (await store.exists(checkpoint)) ? await store.get(checkpoint) : null,
        });
        try {
          const { result, reused } = await runStudioJob(
            workspace,
            {
              workerSource,
              jobJson,
              costUsd,
              creditCapUsd,
              runtimeSec,
              videoDurationSec: seconds,
              onCreated: () => {
                created = true;
              },
              spec: {
                image,
                spot: true,
                autoStopInterval: 15,
                ttlMinutes: 15,
                autoDeleteInterval: 0,
                ephemeral: true,
                public: false,
                language: "python",
                labels: { app: "studio" },
                envVars: {},
                resources: {
                  cpu: gpu.cpu,
                  memoryGiB: gpu.memoryGiB,
                  diskGiB: gpu.diskGiB,
                  gpu: 1,
                  gpuType: gpu.daytonaGpuType,
                },
              },
            },
            background && process.env.STUDIO_WARM_REUSE !== "false" ? 10000 : 0,
          );
          if ((result.workerResult as { error?: string } | null)?.error === "LTX_PROMPT_TOO_LONG") {
            if (!background) await refundLiveJob(workspace, id, created);
            return fail(LTX_LENGTH_ERROR, 422);
          }
          const elapsedMs = Date.now() - started;
          console.info("studio_gpu", { action, elapsedMs, reused, retried });
          if (crewIp && !retried)
            await settlePilot(workspace, id, action, elapsedMs).catch(() =>
              console.warn("Retained GPU budget hold"),
            );
          break;
        } catch (e) {
          if (!/preempt/i.test(String(e)) || attempt || costUsd * 2 > creditCapUsd || runtimeSec * 2 > 750)
            throw e;
          retried = true;
          if (await store.exists(output)) break;
        }
      }
      if (!(await store.exists(output))) throw Error("Missing output");
      return Response.json({ urls: [await store.get(output)] });
    } catch (error) {
      const message = (error instanceof Error ? error.message : String(error)).replace(/https?:\/\/\S+/gi, "[redacted]");
      console.error("studio_gpu_failed", { id, action, created, error: message });
      if (created && (await store.completed(output)))
        return Response.json({ urls: [await store.get(output)] });
      if (!background) await refundLiveJob(workspace, id, created);
      return fail("No completed shot. Check your returned credits.", 502);
    }
  }
}
