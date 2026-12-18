import assert from "node:assert/strict";
import test from "node:test";
import { assertNoSnapshot, runSpotJob } from "../lib/daytona-runner";
import type { RunnerClient, RunnerSandbox } from "../lib/daytona-runner";
import type { SandboxSpec } from "../lib/types";

function spec(): SandboxSpec {
  return {
    image: "pytorch/pytorch:2.11.0-cuda12.8-cudnn9-runtime",
    spot: true,
    autoStopInterval: 15,
    autoDeleteInterval: 0,
    ephemeral: true,
    ttlMinutes: 15,
    public: false,
    language: "python",
    resources: { cpu: 4, memoryGiB: 16, diskGiB: 20, gpu: 1, gpuType: "RTX-PRO-6000" },
    labels: { app: "hearthcut" },
    envVars: {},
  };
}

function sandbox(overrides: Partial<RunnerSandbox> = {}): RunnerSandbox & { removed: boolean; events: string[] } {
  const events: string[] = [];
  const handle: RunnerSandbox & { removed: boolean; events: string[] } = {
    id: "sb-test",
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

test("refuses a create payload that names a snapshot", () => {
  assert.throws(() => assertNoSnapshot({ snapshot: "baked", image: "debian:12", spot: true, autoStopInterval: 15 }), /snapshot/i);
  assert.doesNotThrow(() =>
    assertNoSnapshot({
      image: "pytorch/pytorch:2.11.0-cuda12.8-cudnn9-runtime",
      spot: true,
      autoStopInterval: 15,
    }),
  );
});

test("does not create a sandbox when the credit cap is exceeded", async () => {
  let created = 0;
  const client: RunnerClient = {
    async create() {
      created += 1;
      return sandbox();
    },
    async close() {},
  };
  await assert.rejects(
    () =>
      runSpotJob({
        spec: spec(),
        costUsd: 6,
        creditCapUsd: 5,
        runtimeSec: 30,
        videoDurationSec: 8,
        workerSource: "print('x')",
        jobJson: "{}",
        client,
      }),
    /credit cap/i,
  );
  assert.equal(created, 0);
});

test("deletes a sandbox immediately when it is not spot", async () => {
  const handle = sandbox({ spot: false });
  const client: RunnerClient = {
    async create() {
      return handle;
    },
    async close() {},
  };
  await assert.rejects(
    () =>
      runSpotJob({
        spec: spec(),
        costUsd: 0.02,
        creditCapUsd: 5,
        runtimeSec: 40,
        videoDurationSec: 8,
        workerSource: "print('x')",
        jobJson: "{}",
        client,
      }),
    /spot === false/i,
  );
  assert.equal(handle.removed, true);
  assert.deepEqual(handle.events.filter((event) => event === "exec"), []);
  assert.ok(handle.events.includes("remove"));
});

test("deletes the sandbox after a successful run and after a worker failure", async () => {
  const good = sandbox();
  await runSpotJob({
    spec: spec(),
    costUsd: 0.02,
    creditCapUsd: 5,
    runtimeSec: 40,
    videoDurationSec: 8,
    workerSource: "print('x')",
    jobJson: "{}",
    client: { async create() { return good; }, async close() {} },
  });
  assert.equal(good.removed, true);
  assert.ok(good.events.includes("exec"));
  assert.ok(good.events.includes("autostop:15"));

  const bad = sandbox({
    async exec() {
      bad.events.push("exec");
      return { exitCode: 2, stdout: "ffmpeg failed" };
    },
  });
  await assert.rejects(
    () =>
      runSpotJob({
        spec: spec(),
        costUsd: 0.02,
        creditCapUsd: 5,
        runtimeSec: 40,
        videoDurationSec: 8,
        workerSource: "print('x')",
        jobJson: "{}",
        client: { async create() { return bad; }, async close() {} },
      }),
    /exited 2/,
  );
  assert.equal(bad.removed, true);
});
