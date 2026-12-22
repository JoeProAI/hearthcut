import test from "node:test";
import assert from "node:assert/strict";
import { canSponsor, canReserve, holdMicros, pilotLimit, meetsMargin, economics } from "../lib/pilot";
import { runStudioJob } from "../lib/warm-worker";
import type { RunnerClient } from "../lib/daytona-runner";

test("pilot has a hard application ceiling and reserves for both attempts", () => {
  assert.equal(pilotLimit("900"), 500000000);
  assert.equal(pilotLimit("bad"), 0);
  assert.equal(canReserve(0, 0), false);
  assert.equal(canReserve(500000000 - holdMicros, 500000000), true);
  assert.equal(canReserve(500000001 - holdMicros, 500000000), false);
});
test("margin at full usage includes payment and other costs and fails closed", () => {
  const env = { STUDIO_IMAGE_COST_USD: ".01", STUDIO_VIDEO_COST_USD: ".05", STUDIO_OTHER_COST_USD: ".10" };
  assert.equal(meetsMargin("boost", env), true);
  assert.equal(meetsMargin("creator", env), false);
  assert.equal(meetsMargin("pro", env), false);
  assert.equal(meetsMargin("creator", {}), false);
  assert.equal(economics("free", 0.01, 0.05, 0.1).cost.toFixed(2), "0.30");
  assert.equal(meetsMargin("pro", { ...env, STUDIO_IMAGE_COST_USD: ".004" }), true);
});
const job = {
  spec: {
    image: "test",
    spot: true,
    autoStopInterval: 15,
    ttlMinutes: 15,
    autoDeleteInterval: 0,
    ephemeral: true,
    public: false,
    language: "python",
    labels: { app: "studio" },
    envVars: {},
    resources: { gpu: 1, gpuType: "RTX-PRO-6000", cpu: 4, memoryGiB: 16, diskGiB: 20 },
  },
  runtimeSec: 120,
  costUsd: 0.1,
  creditCapUsd: 1,
  videoDurationSec: 5,
  workerSource: "",
  jobJson: "{}",
} as const;
function mock(fail = false) {
  const stats = { create: 0, remove: 0, clean: 0, close: 0 };
  const connect = async (): Promise<RunnerClient> => ({
    async close() {
      stats.close++;
    },
    async create() {
      stats.create++;
      return {
        id: "box",
        spot: true,
        autoStopMinutes: 15,
        async refresh() {},
        async enforceAutoStop() {},
        async prepare() {},
        async upload() {},
        async download() {
          return new Uint8Array();
        },
        async exec(cmd) {
          if (cmd.includes("rmtree")) stats.clean++;
          return { exitCode: fail ? 1 : 0, stdout: "" };
        },
        async remove() {
          stats.remove++;
        },
      };
    },
  });
  return { stats, connect };
}
test("a clean worker transfers once for the same creator then shuts down", async () => {
  const { connect, stats } = mock();
  const first = runStudioJob("A", job, 200, connect);
  await new Promise((r) => setImmediate(r));
  const second = await runStudioJob("A", job, 5, connect);
  await first;
  assert.equal(second.reused, true);
  assert.deepEqual(stats, { create: 1, remove: 1, clean: 2, close: 1 });
});
test("another account cannot take an idle GPU", async () => {
  const { connect, stats } = mock();
  const first = runStudioJob("A", job, 20, connect);
  await new Promise((r) => setImmediate(r));
  const other = await runStudioJob("B", job, 5, connect);
  await first;
  assert.equal(other.reused, false);
  assert.equal(stats.remove, 2);
});
test("failed renders never enter the idle pool", async () => {
  const { connect, stats } = mock(true);
  await assert.rejects(runStudioJob("A", job, 10, connect), /Worker exited/);
  assert.deepEqual(stats, { create: 1, remove: 1, clean: 0, close: 1 });
});

test("shared launch allowance never exceeds fifty dollars", () => {
  assert.equal(canSponsor(49_500_000, 500_000, 500_000_000), true);
  assert.equal(canSponsor(49_500_001, 500_000, 500_000_000), false);
  assert.equal(canSponsor(49_980_001, 20_000, 50_000_000), false);
  assert.equal(canSponsor(0, holdMicros, 0), false);
  assert.equal(canSponsor(-1, 20_000, 50_000_000), false);
  assert.equal(canSponsor(NaN, 20_000, 50_000_000), false);
});

test("sponsorship requires an explicit valid pilot budget", (t) => {
  const original = process.env.FREE_GPU_PILOT_USD;
  t.after(() => {
    if (original === undefined) delete process.env.FREE_GPU_PILOT_USD;
    else process.env.FREE_GPU_PILOT_USD = original;
  });
  delete process.env.FREE_GPU_PILOT_USD;
  assert.equal(pilotLimit(), 0);
  assert.equal(canSponsor(0, 20_000), false);
  assert.equal(canReserve(0), false);
  assert.equal(pilotLimit(null), 0);
  for (const raw of ["", " ", "-1", "50.000", "1000", "5e1", "invalid", "0"]) {
    process.env.FREE_GPU_PILOT_USD = raw;
    assert.equal(pilotLimit(), 0);
    assert.equal(canSponsor(0, 20_000), false);
  }
  process.env.FREE_GPU_PILOT_USD = "50";
  assert.equal(pilotLimit(), 50_000_000);
  assert.equal(canSponsor(0, 20_000), true);
  for (const limit of [Infinity, NaN, Number.MAX_SAFE_INTEGER + 1, 50_000_000.5, 0, -1]) {
    assert.equal(canReserve(0, limit), false);
    assert.equal(canSponsor(0, 20_000, limit), false);
  }
});

test("crew reservations reject missing or malformed database totals before writing", async (t) => {
  const { reserveCrew, CrewLimit } = await import("../lib/crew");
  const env = process.env;
  process.env = { ...env, FREE_GPU_PILOT_USD: "50", DAILY_FREE_CREDIT_CAP: "100" };
  t.after(() => { process.env = env; });
  for (const budget of [undefined, {}, { used: null }, { used: 0 }, { used: "" }, { used: " 0" }, { used: "1e2" }]) {
    const results = [[], [{ used: 0, account: 0, network: 0 }], budget ? [budget] : []];
    let calls = 0;
    const sql = (async () => results[calls++]) as unknown as Parameters<typeof reserveCrew>[0];
    await assert.rejects(reserveCrew(sql, "workspace", "ip", "job", 1, false),
      (error) => error instanceof CrewLimit && /Free launch budget reached/.test(error.message));
    assert.equal(calls, 3);
  }
});
