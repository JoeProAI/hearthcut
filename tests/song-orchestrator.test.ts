import assert from "node:assert/strict";
import test from "node:test";
import { analyzeDemoSong } from "../lib/song-audio";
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
    async download() {
      return new TextEncoder().encode('{"ok":true}');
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

  const failed = sandbox({
    async exec() {
      failed.events.push("exec");
      return { exitCode: 2, stdout: "render failed" };
    },
  });
  const broken = job(18);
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
          return failed;
        },
        async close() {},
      }),
    /exited 2/,
  );
  assert.equal(failed.removed, true);
});
