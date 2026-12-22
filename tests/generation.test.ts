import test from "node:test";
import assert from "node:assert/strict";
import { generationAvailability, validCreation } from "../lib/generation";
import { POST } from "../app/api/shot/route";
const video = {
  action: "TextVideo",
  prompt: "A wave",
  hd: false,
  comfy: false,
  seconds: 5,
  sources: [],
  expected: 0,
};
const image = { ...video, action: "TextImage", seconds: 1, comfy: true };
const config = {
  ENABLE_STUDIO_SHOTS: "true",
  DAYTONA_API_KEY: "test",
  DAYTONA_WEIGHT_VOLUME_ID: "test",
  DATABASE_URL: "test",
  STUDIO_BUCKET: "test",
  AWS_ACCESS_KEY_ID: "test",
  AWS_SECRET_ACCESS_KEY: "test",
  FIREBASE_PROJECT_ID:"test", FIREBASE_APP_ID:"test",
  FIREBASE_SERVICE_ACCOUNT_JSON:"test", FIREBASE_WEB_API_KEY:"test",
  HEARTHCUT_GPU_IMAGE: "test",
  STUDIO_COMFY_IMAGE: "test",
};
test("Generation requires separate opt ins, credentials and storage", () => {
  assert.deepEqual(generationAvailability(config), {
    createVideo: false,
    createImage: false,
  });
  const on = {
    ...config,
    ENABLE_DAYTONA_VIDEO: "true",
    ENABLE_DAYTONA_IMAGE: "true",
  };
  assert.deepEqual(generationAvailability(on), {
    createVideo: true,
    createImage: true,
  });
  assert.equal(
    generationAvailability({ ...on, STUDIO_COMFY_IMAGE: "" }).createImage,
    false,
  );
  assert.equal(
    generationAvailability({ ...on, DAYTONA_WEIGHT_VOLUME_ID: "" }).createVideo,
    false,
  );
});
test("Generation enforces exact paid or starter quotes and bounded inputs", () => {
  for (const body of [
    video,
    image,
    { ...video, expected: 2 },
    { ...image, expected: 1 },
  ])
    assert.ok(validCreation(body));
  for (const body of [
    { ...video, expected: 1 },
    { ...image, expected: 2 },
    { ...video, hd: true },
    { ...video, prompt: " " },
    { ...image, comfy: false },
    { ...video, seconds: 6 },
  ])
    assert.ok(!validCreation(body));
  const start = { name: crypto.randomUUID() + ".png", start: 0, end: 1 };
  const motion = { ...video, action: "ImageVideo", sources: [start] };
  assert.ok(validCreation(motion));
  for (const sources of [
    [],
    [start, start],
    [{ ...start, name: "https://other/image.png" }],
    [{ ...start, name: crypto.randomUUID() + ".mp4" }],
  ])
    assert.ok(!validCreation({ ...motion, sources }));
});
test("An enabled editing worker cannot start generation", async () => {
  const original = process.env;
  try {
    process.env = { ...config, NODE_ENV: "test" };
    for (const body of [video, image])
      assert.equal(
        (
          await POST(
            new Request("https://example.org/api/shot", {
              method: "POST",
              body: JSON.stringify(body),
            }),
          )
        ).status,
        409,
      );
  } finally {
    process.env = original;
  }
});

import { shotAvailability } from "../lib/shot-config";
import { canTestPlan } from "../lib/plan-payments";

test("editing workers also need a writable output bucket", () => {
  const ready = { ...config, ENABLE_COMFY_SHOTS: "true" };
  assert.deepEqual(shotAvailability(ready), { flashVsr: false, shots: true, comfy: true });
  for (const key of ["AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY", "STUDIO_BUCKET"]) {
    assert.deepEqual(shotAvailability({ ...ready, [key]: "" }), { flashVsr: false, shots: false, comfy: false });
  }
});

test("test checkout requires both promised generators, price and measured margin", () => {
  const before = process.env;
  try {
    process.env = {
      ...config, NODE_ENV: "test", ENABLE_DAYTONA_IMAGE: "true", ENABLE_DAYTONA_VIDEO: "true",
      VERCEL_ENV: "preview", ENABLE_PLAN_SANDBOX: "true",
      STRIPE_PLAN_TEST_KEY: "sk_test_example", STRIPE_PLAN_TEST_WEBHOOK_SECRET: "test",
      STRIPE_TEST_PRICE_CREATOR: "price_example", STUDIO_IMAGE_COST_USD: "0.001",
      STUDIO_VIDEO_COST_USD: "0.01", STUDIO_OTHER_COST_USD: "0.01",
    };
    assert.equal(canTestPlan("creator"), true);
    for (const key of ["ENABLE_DAYTONA_IMAGE", "ENABLE_DAYTONA_VIDEO", "STRIPE_TEST_PRICE_CREATOR", "STUDIO_IMAGE_COST_USD"]) {
      const value = process.env[key];
      delete process.env[key];
      assert.equal(canTestPlan("creator"), false);
      process.env[key] = value;
    }
    process.env.VERCEL_ENV = "production";
    assert.equal(canTestPlan("creator"), false);
  } finally {
    process.env = before;
  }
});
