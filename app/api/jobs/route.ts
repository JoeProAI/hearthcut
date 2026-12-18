import { readFileSync } from "node:fs";
import path from "node:path";
import { requireIdentity } from "../../../cursor/identity";
import { resolveCreditCap } from "@/lib/cap";
import { createDaytonaRunnerClient, runSpotJob } from "@/lib/daytona-runner";
import { listJobs, saveJob } from "@/lib/jobs-store";
import { buildPlan } from "@/lib/plan";
import { validateManifest } from "@/lib/validate";
import type { JobRecord } from "@/lib/types";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET() {
  return NextResponse.json({ jobs: listJobs() });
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
  const record = body as { mode?: unknown; manifest?: unknown };
  const mode = record.mode === "live" ? "live" : "dry-run";
  const validated = validateManifest(record.manifest);
  if (!validated.ok) return NextResponse.json({ error: validated.error }, { status: 400 });
  const cap = resolveCreditCap(validated.manifest.creditCapUsd);
  const plan = buildPlan(validated.manifest, cap);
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
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  if (!process.env.DAYTONA_API_KEY) {
    job.status = "rejected";
    job.error = "DAYTONA_API_KEY is not configured. The dry-run plan is saved and nothing was launched.";
    saveJob(job);
    return NextResponse.json(job, { status: 409 });
  }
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
    });
    job.status = "succeeded";
    job.sandboxId = result.sandboxId;
    job.logTail = result.stdout;
    job.workerResult = result.workerResult;
  } catch (error) {
    job.status = "failed";
    job.error = error instanceof Error ? error.message : "Live spot run failed.";
  } finally {
    await client?.close().catch(() => undefined);
  }
  saveJob(job);
  return NextResponse.json(job, { status: job.status === "succeeded" ? 200 : 502 });
}
