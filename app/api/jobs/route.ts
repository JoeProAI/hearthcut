import { readFileSync } from "node:fs";
import path from "node:path";
import { quoteJob } from "@/lib/billing";
import { commitLiveJob, readAccount, refundLiveJob } from "@/lib/billing-store";
import { resolveCreditCap } from "@/lib/cap";
import { createDaytonaRunnerClient, runSpotJob } from "@/lib/daytona-runner";
import { listJobs, saveJob } from "@/lib/jobs-store";
import { buildPlan } from "@/lib/plan";
import { validateManifest } from "@/lib/validate";
import { workspaceIdFrom } from "@/lib/workspace";
import type { ComfyWorkflow, JobRecord } from "@/lib/types";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET() {
  return NextResponse.json({ jobs: process.env.NODE_ENV === "production" ? [] : listJobs() });
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Job body must be JSON." }, { status: 400 });
  }
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Job body must be an object." }, { status: 400 });
  }
  const record = body as { mode?: unknown; manifest?: unknown; batch?: unknown; comfyImport?: unknown };
  const mode = record.mode === "live" ? "live" : "dry-run";
  if (mode === "live" && process.env.NODE_ENV === "production")
    return NextResponse.json(
      { error: "Use Shot room for uploaded footage. Whole reel plans are dry run only." },
      { status: 409 },
    );
  const validated = validateManifest(record.manifest);
  if (!validated.ok) return NextResponse.json({ error: validated.error }, { status: 400 });
  const cap = resolveCreditCap(validated.manifest.creditCapUsd);
  let plan = buildPlan(validated.manifest, cap);
  const job: JobRecord = {
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    mode,
    status: "dry-run",
    plan,
  };
  if (mode === "dry-run") {
    saveJob(job);
    return NextResponse.json(job);
  }
  if (!plan.estimate.launchAllowed) {
    job.status = "rejected";
    job.error = plan.estimate.blockers.map((blocker) => blocker.message).join(" ");
    saveJob(job);
    return NextResponse.json(job, { status: 422 });
  }
  if (!process.env.DAYTONA_API_KEY) {
    job.status = "rejected";
    job.error = "DAYTONA_API_KEY is not configured. The dry-run plan is saved and nothing was launched.";
    saveJob(job);
    return NextResponse.json(job, { status: 409 });
  }
  const workspace = await workspaceIdFrom(request);
  if ("error" in workspace) return NextResponse.json({ error: workspace.error }, { status: 401 });
  const account = await readAccount(workspace.id);
  const imported = parseComfyImport(record.comfyImport);
  if ("error" in imported) return NextResponse.json({ error: imported.error }, { status: 400 });
  if (record.batch === true && !account.entitlements.batchQueue) {
    return NextResponse.json({ error: "A Studio or Batch pack unlocks the batch queue." }, { status: 402 });
  }
  if (imported.workflow && !account.entitlements.comfyImport) {
    return NextResponse.json({ error: "A Batch pack unlocks custom ComfyUI JSON." }, { status: 402 });
  }
  const quote = quoteJob({
    stages: validated.manifest.stages,
    picks: validated.manifest.modelPicks,
    delivery: validated.manifest.delivery,
  });
  const settlement = await commitLiveJob(workspace.id, quote, job.id);
  if (!settlement.ok) {
    job.status = "rejected";
    job.error = settlement.error;
    saveJob(job);
    return NextResponse.json(job, { status: 402 });
  }
  plan = buildPlan(validated.manifest, cap, { watermark: settlement.watermark });
  if (imported.workflow) {
    plan.comfy.enabled = true;
    plan.comfy.workflow = imported.workflow;
  }
  if (record.batch === true) {
    plan.sandbox.labels.queue = account.entitlements.priority ? "priority" : "batch";
  }
  job.plan = plan;
  job.billing = { mode: settlement.mode, credits: settlement.credits, watermark: settlement.watermark };
  job.status = "running";
  saveJob(job);
  let client: Awaited<ReturnType<typeof createDaytonaRunnerClient>> | null = null;
  try {
    client = await createDaytonaRunnerClient();
    const workerSource = readFileSync(path.join(process.cwd(), "worker", "comfy_ffmpeg_worker.py"), "utf8");
    const jobJson = JSON.stringify({ commands: plan.sandboxCommands, comfy: plan.comfy });
    const result = await runSpotJob({
      spec: { ...plan.sandbox, name: `hearthcut${job.id.replace(/-/g, "").slice(0, 12)}` },
      costUsd: plan.estimate.costUsd,
      creditCapUsd: plan.creditCapUsd,
      runtimeSec: plan.estimate.runtimeSec,
      videoDurationSec: plan.videoDurationSec,
      workerSource,
      jobJson,
      client,
      onCreated: (id) => {
        job.sandboxId = id;
      },
    });
    job.status = "succeeded";
    job.sandboxId = result.sandboxId;
    job.logTail = result.stdout;
    job.workerResult = result.workerResult;
  } catch (error) {
    job.status = "failed";
    job.error = error instanceof Error ? error.message : "Live spot run failed.";
    if (!job.sandboxId) await refundLiveJob(workspace.id, job.id);
  } finally {
    await client?.close().catch(() => undefined);
  }
  saveJob(job);
  return NextResponse.json(job, { status: job.status === "succeeded" ? 200 : 502 });
}

function parseComfyImport(value: unknown): { workflow: ComfyWorkflow | null } | { error: string } {
  if (value === undefined || value === null || value === "") return { workflow: null };
  let parsed: unknown = value;
  if (typeof value === "string") {
    try {
      parsed = JSON.parse(value);
    } catch {
      return { error: "Comfy JSON must parse." };
    }
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return { error: "Comfy JSON must be an object." };
  const body = parsed as { prompt?: unknown; client_id?: unknown; extra_data?: ComfyWorkflow["extra_data"] };
  if (!body.prompt || typeof body.prompt !== "object" || Array.isArray(body.prompt))
    return { error: "Comfy JSON needs a prompt object." };
  return {
    workflow: {
      client_id: typeof body.client_id === "string" ? body.client_id : "hearthcut",
      prompt: body.prompt as ComfyWorkflow["prompt"],
      extra_data: body.extra_data ?? { hearthcut: { models: [] } },
    },
  };
}
