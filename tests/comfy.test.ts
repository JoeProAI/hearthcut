import test from "node:test";
import assert from "node:assert/strict";
import { shotAvailability } from "../lib/shot-config";
import { POST } from "../app/api/shot/route";

const config = {
  DAYTONA_API_KEY: "test",
  DAYTONA_WEIGHT_VOLUME_ID: "volume",
  ENABLE_STUDIO_SHOTS: "true",
  ENABLE_COMFY_SHOTS: "true",
  DATABASE_URL: "postgres://localhost/unused",
  STUDIO_COMFY_IMAGE: "test",
  STUDIO_BUCKET: "test",
  AWS_ACCESS_KEY_ID: "test",
  AWS_SECRET_ACCESS_KEY: "test",
};

test("ComfyUI needs explicit opt in, private media, weights and a separate worker image", () => {
  assert.deepEqual(shotAvailability(config), { flashVsr: false, shots: false, comfy: true });
  for (const key of Object.keys(config)) assert.equal(shotAvailability({ ...config, [key]: "" }).comfy, false);
  assert.deepEqual(shotAvailability({ ...config, HEARTHCUT_GPU_IMAGE: "direct", ENABLE_COMFY_SHOTS: "false" }),
    { flashVsr: false, shots: true, comfy: false });
});

test("unapproved graphs and disabled engines are rejected before billing", async () => {
  const original = process.env;
  process.env = { ...original, ...config, HEARTHCUT_GPU_IMAGE: "" };
  const request = async (action: string, comfy: unknown) =>
    (await POST(new Request("https://example.org/api/shot", {
      method: "POST", body: JSON.stringify({ action, comfy }),
    }))).status;
  try {
    assert.equal(await request("RIFE", { prompt: {} }), 400);
    assert.equal(await request("Retake", true), 400);
    assert.equal(await request("SeedVR2", false), 409);
    process.env.ENABLE_COMFY_SHOTS = "false";
    process.env.HEARTHCUT_GPU_IMAGE = "direct";
    assert.equal(await request("RIFE", true), 409);
  } finally {
    process.env = original;
  }
});

test("FlashVSR requires both direct shots and its own switch", () => {
  const enabled = { ...config, ENABLE_FLASHVSR: "true" };
  assert.equal(shotAvailability(enabled).flashVsr, false);
  assert.equal(shotAvailability({ ...enabled, HEARTHCUT_GPU_IMAGE: "direct" }).flashVsr, true);
});
