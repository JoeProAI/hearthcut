import { AUTO_STOP_SECONDS } from "./models";
import type { SandboxSpec } from "./types";

export class LaunchRejectedError extends Error {
  readonly code: "CREDIT_CAP" | "AUTO_STOP_WINDOW" | "EMPTY_TIMELINE" | "SPEC";

  constructor(code: LaunchRejectedError["code"], message: string) {
    super(message);
    this.name = "LaunchRejectedError";
    this.code = code;
  }
}

export class NonSpotSandboxError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NonSpotSandboxError";
  }
}

export class SnapshotForbiddenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SnapshotForbiddenError";
  }
}

export interface RunnerSandbox {
  id: string;
  spot: boolean | undefined;
  autoStopMinutes: number | undefined;
  refresh(): Promise<void>;
  enforceAutoStop(minutes: number): Promise<void>;
  prepare(): Promise<void>;
  upload(remotePath: string, bytes: Uint8Array): Promise<void>;
  download(remotePath: string): Promise<Uint8Array>;
  exec(command: string, cwd: string, timeoutSec: number): Promise<{ exitCode: number; stdout: string }>;
  remove(): Promise<void>;
}

export interface RunnerClient {
  create(spec: SandboxSpec): Promise<RunnerSandbox>;
  close(): Promise<void>;
}

export interface RunResult {
  sandboxId: string;
  stdout: string;
  workerResult: unknown;
}

export function assertNoSnapshot(params: object): void {
  if (Object.prototype.hasOwnProperty.call(params, "snapshot")) {
    throw new SnapshotForbiddenError("HearthCut refuses to create Daytona sandboxes from snapshots.");
  }
  const image = (params as { image?: unknown }).image;
  if (typeof image !== "string" || image.length === 0) {
    throw new LaunchRejectedError("SPEC", "Sandbox create requires a public image reference.");
  }
  if ((params as { spot?: unknown }).spot !== true) {
    throw new LaunchRejectedError("SPEC", "Sandbox create must set spot=true.");
  }
  if ((params as { autoStopInterval?: unknown }).autoStopInterval !== 15) {
    throw new LaunchRejectedError("SPEC", "Sandbox create must set a 15-minute auto-stop.");
  }
}

export function assertLaunchAllowed(input: {
  costUsd: number;
  creditCapUsd: number;
  runtimeSec: number;
  videoDurationSec: number;
  spec: SandboxSpec;
}): void {
  if (!(input.videoDurationSec > 0)) {
    throw new LaunchRejectedError("EMPTY_TIMELINE", "Add a video clip before a live render.");
  }
  if (
    !(input.costUsd >= 0 && input.creditCapUsd > 0 && input.runtimeSec > 0) ||
    input.costUsd > Math.min(5, input.creditCapUsd) + 1e-9
  ) {
    throw new LaunchRejectedError(
      "CREDIT_CAP",
      `Estimated cost $${input.costUsd.toFixed(4)} exceeds the $${input.creditCapUsd.toFixed(2)} credit cap.`,
    );
  }
  if (input.runtimeSec > AUTO_STOP_SECONDS) {
    throw new LaunchRejectedError(
      "AUTO_STOP_WINDOW",
      `Estimated runtime ${Math.ceil(input.runtimeSec)}s exceeds the 15-minute spot auto-stop.`,
    );
  }
  if (
    input.spec.resources.gpuType === "B300" ||
    !input.spec.ephemeral ||
    input.spec.autoDeleteInterval !== 0 ||
    input.spec.spot !== true ||
    input.spec.autoStopInterval !== 15 ||
    input.spec.ttlMinutes !== 15
  ) {
    throw new LaunchRejectedError("SPEC", "Sandbox spec drifted from the spot guardrails.");
  }
  if ("snapshot" in input.spec) {
    throw new SnapshotForbiddenError("Sandbox spec included a snapshot.");
  }
  if (!input.spec.image) {
    throw new LaunchRejectedError("SPEC", "Sandbox spec is missing an image.");
  }
}

/**
 * Spot-only Daytona execution.
 * Creates from an image (never a snapshot), verifies spot === true, enforces a
 * 15-minute auto-stop, and deletes the sandbox in a finally block.
 */
export async function runSpotJob(opts: {
  spec: SandboxSpec;
  costUsd: number;
  creditCapUsd: number;
  runtimeSec: number;
  videoDurationSec: number;
  workerSource: string;
  jobJson: string;
  client: RunnerClient;
  onCreated?: (id: string) => void;
  workerFile?: string;
  command?: string;
  extraFiles?: { remotePath: string; bytes: Uint8Array }[];
  beforeCleanup?: (box: RunnerSandbox, workerResult: unknown) => Promise<void>;
  // Only transfer ownership after a successful execution and cleanup.
  handoff?: (box:RunnerSandbox)=>Promise<boolean>;
}): Promise<RunResult> {
  assertLaunchAllowed(opts);
  let sandbox: RunnerSandbox | undefined;
  let transferred = false;
  let removed = false;
  let primary: unknown;
  let result: RunResult | undefined;
  const remove = async () => {
    if (!sandbox || removed) return;
    await sandbox.remove();
    removed = true;
  };
  try {
    sandbox = await opts.client.create(opts.spec);
    opts.onCreated?.(sandbox.id);
    await sandbox.refresh();
    if (sandbox.spot !== true) {
      const observed = sandbox.spot;
      const id = sandbox.id;
      await remove();
      throw new NonSpotSandboxError(`Refusing sandbox ${id}: spot === ${String(observed)}. Deleted immediately.`);
    }
    await sandbox.enforceAutoStop(15);
    await sandbox.refresh();
    if (sandbox.autoStopMinutes !== 15) {
      const observed = sandbox.autoStopMinutes;
      await remove();
      throw new LaunchRejectedError("SPEC", `Auto-stop stayed at ${String(observed)} minutes. Sandbox deleted.`);
    }
    await sandbox.prepare();
    const workerFile = opts.workerFile || "comfy_ffmpeg_worker.py";
    await sandbox.upload(`hearthcut/${workerFile}`, new TextEncoder().encode(opts.workerSource));
    await sandbox.upload("hearthcut/job.json", new TextEncoder().encode(opts.jobJson));
    for (const file of opts.extraFiles ?? []) {
      await sandbox.upload(file.remotePath, file.bytes);
    }
    const timeout = Math.max(60, Math.min(14 * 60, Math.ceil(opts.runtimeSec + 120)));
    const exec = await sandbox.exec(opts.command || `python3 ${workerFile} job.json`, "hearthcut", timeout);
    let workerResult: unknown = null;
    try {
      const raw = await sandbox.download("hearthcut/output/result.json");
      workerResult = JSON.parse(new TextDecoder().decode(raw));
    } catch {
      workerResult = null;
    }
    if (exec.exitCode !== 0) {
      throw new Error(`Worker exited ${exec.exitCode}: ${exec.stdout.slice(-1500)}`);
    }
    result = { sandboxId: sandbox.id, stdout: exec.stdout.slice(-4000), workerResult };
    if (opts.beforeCleanup) await opts.beforeCleanup(sandbox, workerResult);
    if (opts.handoff) transferred = await opts.handoff(sandbox);
  } catch (error) {
    primary = error;
  } finally {
    if (sandbox && !removed && !transferred) {
      try {
        await sandbox.remove();
        removed = true;
      } catch (cleanup) {
        if (!primary) primary = cleanup;
      }
    }
  }
  if (primary) {
    if (primary instanceof Error) throw primary;
    throw new Error(String(primary));
  }
  if (!result) throw new Error("Spot job ended without a result.");
  return result;
}

interface SessionLogs {
  output?: string;
  stdout?: string;
  stderr?: string;
}

interface SdkSandbox {
  id: string;
  spot?: boolean;
  autoStopInterval?: number;
  refreshData(): Promise<void>;
  setAutostopInterval(interval: number): Promise<void>;
  delete(timeout?: number, wait?: boolean): Promise<void>;
  fs: {
    createFolder(path: string, mode: string): Promise<void>;
    uploadFile(file: Buffer, remotePath: string, timeout?: number): Promise<void>;
    downloadFile(remotePath: string, timeout?: number): Promise<Buffer>;
  };
  process: {
    createSession?(sessionId: string): Promise<void>;
    executeSessionCommand?(
      sessionId: string,
      req: { command: string; runAsync?: boolean },
    ): Promise<SessionLogs & { cmdId?: string; exitCode?: number }>;
    getSessionCommand?(sessionId: string, commandId: string): Promise<{ id?: string; exitCode?: number }>;
    getSessionCommandLogs?(sessionId: string, commandId: string): Promise<SessionLogs>;
    deleteSession?(sessionId: string): Promise<void>;
    executeCommand(
      command: string,
      cwd?: string,
      env?: Record<string, string>,
      timeout?: number,
    ): Promise<{ exitCode: number; result: string }>;
  };
}

export async function createDaytonaRunnerClient(): Promise<RunnerClient> {
  const apiKey = process.env.DAYTONA_API_KEY;
  if (!apiKey) throw new Error("DAYTONA_API_KEY is not configured.");
  const { Daytona } = await import("@daytona/sdk");
  const { GpuType } = await import("@daytona/sdk/v0");
  const gpuEnum: Record<SandboxSpec["resources"]["gpuType"], string> = {
    "RTX-PRO-6000": GpuType.RTX_PRO_6000,
    H200: GpuType.H200,
    B300: GpuType.B300,
  };
  const daytona = new Daytona({ apiKey });
  return {
    async create(spec) {
      const gpuType = gpuEnum[spec.resources.gpuType];
      const params = {
        name: spec.name,
        image: spec.image,
        ...(spec.labels.app === "studio" && process.env.DAYTONA_WEIGHT_VOLUME_ID
          ? { volumes: [{ volumeId: process.env.DAYTONA_WEIGHT_VOLUME_ID, mountPath: "/weights" }] }
          : {}),
        language: "python" as const,
        spot: true as const,
        autoStopInterval: 15 as const,
        autoDeleteInterval: 0,
        ephemeral: true,
        ttlMinutes: 15,
        public: false as const,
        labels: spec.labels,
        envVars: spec.envVars,
        resources: {
          cpu: spec.resources.cpu,
          memory: spec.resources.memoryGiB,
          disk: spec.resources.diskGiB,
          gpu: 1,
          gpuType,
        },
      };
      assertNoSnapshot(params);
      const created = await daytona.v0.create(params, { timeout: 180 });
      return adaptSandbox(created as SdkSandbox);
    },
    async close() {
      await daytona.close();
    },
  };
}

export function adaptSandbox(sandbox: SdkSandbox, { pollIntervalMs = 3000 } = {}): RunnerSandbox {
  return {
    id: sandbox.id,
    get spot() {
      return sandbox.spot;
    },
    get autoStopMinutes() {
      return sandbox.autoStopInterval;
    },
    refresh: () => sandbox.refreshData(),
    enforceAutoStop: (minutes) => sandbox.setAutostopInterval(minutes),
    async prepare() {
      await sandbox.fs.createFolder("hearthcut/output", "755");
    },
    async upload(remotePath, bytes) {
      await sandbox.fs.uploadFile(Buffer.from(bytes), remotePath);
    },
    async download(remotePath) {
      const file = await sandbox.fs.downloadFile(remotePath);
      return new Uint8Array(file);
    },
    async exec(command, cwd, timeoutSec) {
      const proc = sandbox.process;
      if (
        timeoutSec <= 60 || !proc.createSession || !proc.executeSessionCommand ||
        !proc.getSessionCommand || !proc.getSessionCommandLogs || !proc.deleteSession
      ) {
        const response = await proc.executeCommand(command, cwd, undefined, timeoutSec);
        return { exitCode: response.exitCode, stdout: response.result ?? "" };
      }

      // Keep each toolbox request short even when inference runs for several minutes.
      const sessionId = `studio-${crypto.randomUUID().slice(0, 12)}`;
      const deadline = Date.now() + timeoutSec * 1000;
      const checkDeadline = () => {
        if (Date.now() >= deadline) throw new Error(`Worker command timed out after ${timeoutSec}s`);
      };
      let completed = false;
      try {
        await proc.createSession(sessionId);
        checkDeadline();
        const fullCmd = cwd && cwd !== "." ? `cd '${cwd.replaceAll("'", `'"'"'`)}' && ${command}` : command;
        const response = await proc.executeSessionCommand(sessionId, { command: fullCmd, runAsync: true });
        checkDeadline();
        const { cmdId } = response;
        let { exitCode } = response;
        let failures = 0;
        while (typeof exitCode !== "number") {
          if (!cmdId) throw new Error("Daytona session returned no command ID");
          await new Promise((resolve) => setTimeout(resolve, Math.min(pollIntervalMs, deadline - Date.now())));
          checkDeadline();
          try {
            exitCode = (await proc.getSessionCommand(sessionId, cmdId)).exitCode;
            failures = 0;
          } catch (error) {
            checkDeadline();
            if (++failures > 5) throw error;
          }
          checkDeadline();
        }
        const logs = cmdId ? await proc.getSessionCommandLogs(sessionId, cmdId).catch(() => response) : response;
        const stdout = logs.output || [logs.stdout, logs.stderr].filter(Boolean).join("\n");
        completed = true;
        return { exitCode, stdout };
      } finally {
        try {
          await proc.deleteSession(sessionId);
        } catch (error) {
          if (completed) throw error;
        }
      }
    },
    remove: () => sandbox.delete(60, true),
  };
}
