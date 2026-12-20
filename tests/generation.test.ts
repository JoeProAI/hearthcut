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
