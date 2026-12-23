import { DEFAULT_MODEL_PICKS } from "../lib/models";
import assert from "node:assert/strict";
import test from "node:test";
import { buildPlan } from "../lib/plan";
import { validateManifest } from "../lib/validate";
import type { JobManifest } from "../lib/types";

function manifest(extra?: Partial<JobManifest>): JobManifest {
  return {
    projectName: "Demo Reel",
    aspect: "1:1",
    fps: 30,
    clips: [
      {
        id: "v1",
        name: "Phosphor Bars",
        track: "video",
        start: 0,
        inPoint: 0,
        outPoint: 2.6,
        width: 1080,
        height: 1920,
        hasAudio: false,
        grade: { contrast: 1.06, saturation: 1.1, sharpen: 0.2 },
        volume: 1,
      },
      {
        id: "v2",
        name: "Volt Lattice",
        track: "video",
        start: 2.6,
        inPoint: 0.2,
        outPoint: 2.9,
        width: 1080,
        height: 1920,
        hasAudio: false,
        grade: { contrast: 1, saturation: 1, sharpen: 0 },
        volume: 1,
      },
      {
        id: "a1",
        name: "Kick Bed",
        track: "audio",
        start: 0,
        inPoint: 0,
        outPoint: 5.3,
        volume: 0.8,
      },
    ],
    captions: [{ text: "HEARTH: CUT", start: 0.4, end: 4.8 }],
    stages: ["square-frame", "loudnorm-mix", "beat-sync"],
    beatMarkers: [0.5, 1.1, 1.7, 3.1],
    contactSheet: true,
    coverFrame: true,
    ...extra,
  };
}

test("square social plan blurs the sides and stays spot-only", () => {
  const validated = validateManifest(manifest());
  assert.equal(validated.ok, true);
  if (!validated.ok) return;
  const plan = buildPlan(validated.manifest, 5);
  assert.equal(plan.aspect, "1:1");
  assert.equal(plan.width, 1080);
  assert.equal(plan.height, 1080);
  assert.match(plan.ffmpegScript, /boxblur=24:2/);
  assert.match(plan.ffmpegScript, /overlay=\(W-w\)\/2:\(H-h\)\/2/);
  assert.match(plan.ffmpegScript, /vignette=angle=PI\/5/);
  assert.match(plan.ffmpegScript, /loudnorm=I=-14:TP=-1.5:LRA=11/);
  assert.match(plan.ffmpegScript, /HEARTH\\: CUT/);
  assert.equal(plan.sandbox.spot, true);
  assert.equal(plan.sandbox.autoStopInterval, 15);
  assert.equal(plan.sandbox.ttlMinutes, 15);
  assert.equal(plan.sandbox.ephemeral, true);
  assert.equal("snapshot" in plan.sandbox, false);
  assert.ok(plan.sandbox.image.includes("pytorch"));
  assert.equal(plan.guardrails.createFromSnapshot, false);
  assert.equal(plan.ffmpegArgv[0][0], "ffmpeg");
  assert.equal(plan.sandboxCommands[0][0], "ffmpeg");
  assert.ok(plan.sandboxCommands[0].includes("lavfi"));
  assert.equal(plan.ffmpegArgv.length, 3);
  assert.equal(plan.estimate.launchAllowed, true);
  assert.equal(plan.estimate.gpuId, "rtx-pro-6000");
  assert.ok(plan.comfy.workflow.extra_data.hearthcut.models.some((model) => model.hfId.includes("/")));
});

test("stacked GPU stages stay on RTX PRO 6000 and can trip the auto-stop", () => {
  const validated = validateManifest(
    manifest({
      stages: ["ltx-2.5", "comfy-v2v", "rife", "upscale", "square-frame", "loudnorm-mix"],
    }),
  );
  assert.equal(validated.ok, true);
  if (!validated.ok) return;
  const plan = buildPlan(validated.manifest, 5);
  const pinned = plan.comfy.workflow.extra_data.hearthcut.models.map((model) => model.hfId);
  assert.equal(plan.estimate.gpuId, "rtx-pro-6000");
  assert.ok(plan.estimate.peakVramGb <= 96);
  assert.ok(plan.estimate.peakVramGb >= 80);
  assert.equal(plan.sandbox.resources.gpuType, "RTX-PRO-6000");
  assert.equal(plan.comfy.enabled, true);
  assert.ok(pinned.includes("Lightricks/LTX-2.5"));
  assert.ok(pinned.includes("ByteDance/Bernini-R"));
  assert.ok(pinned.includes("ZhengPeng7/BiRefNet"));
  assert.ok(pinned.includes("Comfy-Org/Frame-Interpolation"));
  assert.ok(pinned.includes("ByteDance-Seed/SeedVR2-7B"));
  assert.ok(pinned.includes("tencent/HunyuanVideo-Foley"));
  assert.match(plan.comfy.workflow.extra_data.hearthcut.gatedNote ?? "", /LTX-2\.x Community License/);
  const blob = JSON.stringify(plan).toLowerCase();
  for (const banned of ["mmaudio", "matanyone", "gimm-vfi", "minimax", "real-esrgan", "rife47"]) {
    assert.equal(blob.includes(banned), false, banned);
  }
  assert.ok(plan.estimate.blockers.some((blocker) => blocker.code === "AUTO_STOP_WINDOW"));
  assert.equal(plan.estimate.launchAllowed, false);
  assert.ok(plan.estimate.costUsd >= plan.estimate.costUsdLow);
});

test("rejects a model that is not in the commercial stack", () => {
  const rejected = validateManifest(manifest({ modelPicks: { ...DEFAULT_MODEL_PICKS, generator: "minimax-h3" } }));
  assert.equal(rejected.ok, false);
});

test("validation rejects an unknown stage and a backwards trim", () => {
  const badStage = validateManifest(manifest({ stages: ["nope" as never] }));
  assert.equal(badStage.ok, false);
  const bad = manifest();
  bad.clips[0].outPoint = 0;
  const badTrim = validateManifest(bad);
  assert.equal(badTrim.ok, false);
});
