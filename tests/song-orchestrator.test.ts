import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { analyzeDemoSong } from "../lib/song-audio";
import { forgetSongJobCache, getSongJob, saveSongJob } from "../lib/song-store";
import { getSongObject, putSongObject } from "../lib/song-media";
import { applyMockKeyframes, buildCastSheet } from "../lib/song-keyframes";
import { runDrySongPipeline, runLiveSongPipeline } from "../lib/song-orchestrator";
import { estimateSongJob, type SongJob } from "../lib/song-video";
import type { RunnerClient, RunnerSandbox } from "../lib/daytona-runner";

function job(cap = 18): SongJob {
  const grid = applyMockKeyframes(analyzeDemoSong({ hybrid: true }), buildCastSheet("night", "lead"));
  return {
    id: "song-test",
    createdAt: new Date().toISOString(),
    mode: "live",
    status: "keyframes",
    pipeline: "fast",
    parallelism: 2,
    creditCapUsd: cap,
    watermark: false,
    aspects: ["16:9", "9:16"],
    style: "night",
    characterNote: "lead",
    source: { kind: "demo", label: "demo" },
    grid,
    estimate: estimateSongJob({ pipeline: "fast", parallelism: 2, shots: grid.shots, creditCapUsd: cap }),
    workers: [],
    polish: { bestTake: true, seedvr2: false, rife: false, lut: "studio-film", grain: "35mm", loudnorm: true },
    exports: [],
    sandboxIds: [],
  };
}

function tinyMp4(): Uint8Array {
  const dir = mkdtempSync(path.join(tmpdir(), "song-clip-"));
  const file = path.join(dir, "clip.mp4");
  const made = spawnSync("ffmpeg", ["-nostdin", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "color=c=black:s=320x180:d=0.4:r=24", "-pix_fmt", "yuv420p", file]);
  if (made.status !== 0) throw new Error("Could not make a test clip.");
  return new Uint8Array(readFileSync(file));
}

const CLIP = tinyMp4();

function sandbox(overrides: Partial<RunnerSandbox> = {}): RunnerSandbox & { removed: boolean; events: string[] } {
  const events: string[] = [];
  const handle: RunnerSandbox & { removed: boolean; events: string[] } = {
    id: "sb-song",
    spot: true,
    autoStopMinutes: 15,
    removed: false,
    events,
    async refresh() {
      events.push("refresh");
    },
    async enforceAutoStop(minutes) {
      events.push(`autostop:${minutes}`);
      handle.autoStopMinutes = minutes;
    },
    async prepare() {
      events.push("prepare");
    },
    async upload(remotePath) {
      events.push(`upload:${remotePath}`);
    },
    async download(remotePath) {
      events.push(`download:${remotePath}`);
      if (remotePath.endsWith(".json")) return new TextEncoder().encode('{"ok":true}');
      return CLIP;
    },
    async exec() {
      events.push("exec");
      return { exitCode: 0, stdout: "rendered" };
    },
    async remove() {
      events.push("remove");
      handle.removed = true;
    },
    ...overrides,
  };
  return handle;
}

test("dry-run marks every worker deleted and never needs a Daytona client", async () => {
  const planned = job();
  planned.mode = "dry-run";
  const done = await runDrySongPipeline(planned);
  assert.equal(done.status, "succeeded");
  assert.ok(done.workers.length >= 1);
  assert.ok(done.workers.every((worker) => worker.status === "deleted" && worker.spot === true));
  assert.ok(done.grid.shots.every((shot) => shot.takes.some((take) => take.selected)));
});

test("live song launch refuses a cap breach before any sandbox is created", async () => {
  let created = 0;
  const planned = job(0.2);
  planned.estimate = estimateSongJob({
    pipeline: "fast",
    parallelism: 2,
    shots: planned.grid.shots,
    creditCapUsd: 0.2,
  });
  const client: RunnerClient = {
    async create() {
      created += 1;
      return sandbox();
    },
    async close() {},
  };
  await assert.rejects(() => runLiveSongPipeline(planned, client), /cap|exceeds/i);
  assert.equal(created, 0);
});

test("live song launch deletes a non-spot sandbox immediately", async () => {
  const handle = sandbox({ spot: false });
  const planned = job(18);
  planned.parallelism = 1;
  planned.estimate = estimateSongJob({
    pipeline: "fast",
    parallelism: 1,
    shots: planned.grid.shots,
    creditCapUsd: 18,
  });
  if (!planned.estimate.launchAllowed) {
    planned.parallelism = 8;
    planned.estimate = estimateSongJob({
      pipeline: "fast",
      parallelism: 8,
      shots: planned.grid.shots,
      creditCapUsd: 18,
    });
  }
  await assert.rejects(
    () =>
      runLiveSongPipeline(planned, {
        async create() {
          return handle;
        },
        async close() {},
      }),
    /spot === false/i,
  );
  assert.equal(handle.removed, true);
  assert.equal(handle.events.includes("exec"), false);
});

test("live song launch deletes every sandbox after success and after a worker failure", async () => {
  const boxes: Array<ReturnType<typeof sandbox>> = [];
  const planned = job(18);
  planned.parallelism = 8;
  planned.estimate = estimateSongJob({
    pipeline: "fast",
    parallelism: 8,
    shots: planned.grid.shots,
    creditCapUsd: 18,
  });
  assert.equal(planned.estimate.launchAllowed, true);
  await runLiveSongPipeline(planned, {
    async create() {
      const handle = sandbox({ id: `sb-${boxes.length}` });
      boxes.push(handle);
      return handle;
    },
    async close() {},
  });
  assert.ok(boxes.length >= 1);
  assert.ok(boxes.every((box) => box.removed));
  assert.ok(boxes.every((box) => box.events.includes("autostop:15")));
  assert.ok(boxes.some((box) => box.events.some((event) => event.startsWith("download:") && event.endsWith(".mp4"))));
  assert.equal(planned.exports.length, 2);
  assert.equal(planned.status, "succeeded");

  const failedBoxes: Array<ReturnType<typeof sandbox>> = [];
  const broken = job(18);
  broken.id = "song-fail";
  broken.parallelism = 8;
  broken.estimate = estimateSongJob({
    pipeline: "fast",
    parallelism: 8,
    shots: broken.grid.shots,
    creditCapUsd: 18,
  });
  await assert.rejects(
    () =>
      runLiveSongPipeline(broken, {
        async create() {
          const handle = sandbox({
            id: `fail-${failedBoxes.length}`,
            async exec() {
              handle.events.push("exec");
              return { exitCode: 2, stdout: "render failed" };
            },
          });
          failedBoxes.push(handle);
          return handle;
        },
        async close() {},
      }),
    /exited 2/,
  );
  assert.ok(failedBoxes.length >= 1);
  assert.ok(failedBoxes.every((box) => box.removed));
});

test("live song shards overlap instead of waiting for each sandbox to finish", async () => {
  let inFlight = 0;
  let peak = 0;
  const planned = job(18);
  planned.id = "song-parallel";
  planned.parallelism = 4;
  planned.estimate = estimateSongJob({
    pipeline: "fast",
    parallelism: 4,
    shots: planned.grid.shots,
    creditCapUsd: 18,
  });
  await runLiveSongPipeline(planned, {
    async create() {
      const handle = sandbox({
        id: `par-${peak}-${inFlight}`,
        async exec() {
          inFlight += 1;
          peak = Math.max(peak, inFlight);
          handle.events.push("exec");
          await new Promise((resolve) => setTimeout(resolve, 40));
          inFlight -= 1;
          return { exitCode: 0, stdout: "rendered" };
        },
      });
      return handle;
    },
    async close() {},
  });
  assert.ok(peak >= 2, `expected overlapping workers, peak was ${peak}`);
});

test("song jobs reload after the in-memory cache is cleared", async () => {
  const planned = job();
  planned.id = "song-store";
  await saveSongJob(planned);
  forgetSongJobCache(planned.id);
  const loaded = await getSongJob(planned.id);
  assert.equal(loaded?.id, planned.id);
  await putSongObject(planned.id, "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.mp4", Buffer.from("export"), "video/mp4");
  const stored = await getSongObject(planned.id, "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.mp4");
  assert.equal(stored?.toString(), "export");
});
