import test from "node:test";
import assert from "node:assert/strict";
import { validCreation } from "../lib/generation";
import { museBody } from "../lib/openrouter";
import { directionError, SHOT_DIRECTION_LIMIT } from "../lib/shot-direction";

const full = "Film " + "a".repeat(SHOT_DIRECTION_LIMIT - 5);
const above = full + " ";
test("Muse video, extensions and images keep the complete direction up to 16,000 characters", () => {
  assert.equal(SHOT_DIRECTION_LIMIT, 16_000);
  const input = { kind: "video" as const, count: 4, images: [], videos: [], audios: [], ratio: "16:9", size: "1024x1024" };
  for (const options of [input, { ...input, previous: "prior" }, { ...input, kind: "image" as const }]) {
    for (const prompt of ["A wave", full]) assert.equal(museBody({ ...options, prompt }).prompt, prompt);
    assert.throws(() => museBody({ ...options, prompt: above }), /16,000/);
  }
});
test("creation and edit directions reject overflow, blank text and null characters before rendering", () => {
  for (const action of ["TextVideo", "ImageVideo", "TextImage"]) {
    const still = action === "TextImage";
    const sources = action === "ImageVideo" ? [{ name: crypto.randomUUID() + ".png", start: 0, end: 1 }] : [];
    const body = { action, sources, seconds: still ? 1 : 5, hd: false, comfy: still, expected: 0 };
    for (const prompt of ["A wave", full]) {
      assert.equal(directionError(prompt), "");
      assert.ok(validCreation({ ...body, prompt }));
    }
    for (const prompt of [above, "", " ", "a\0b"]) {
      assert.ok(directionError(prompt));
      assert.equal(validCreation({ ...body, prompt }), false);
    }
  }
});

test("LTX shot edits validate the raw direction before looking up an account or billing", async t => {
  const account = t.mock.fn(async () => ({ error: "Sign in" }));
  for (const [path, exports] of Object.entries({
    "../lib/shot-config": { shotAvailability: () => ({ shots: true }) },
    "../lib/workspace": { workspaceIdFrom: account },
  })) {
    const id = require.resolve(path);
    const original = require.cache[id];
    require.cache[id] = { id, loaded: true, exports } as NodeModule;
    t.after(() => {
      if (original) require.cache[id] = original;
      else delete require.cache[id];
    });
  }
  const { POST } = await import("../app/api/shot/route");
  const submit = (prompt: string) => POST(new Request("https://studio.test/api/shot", {
    method: "POST", body: JSON.stringify({ action: "Retake", prompt }),
  }));
  const rejected = await submit(above);
  assert.equal(rejected.status, 400);
  assert.match((await rejected.json()).error, /16,000/);
  assert.equal(account.mock.callCount(), 0);
  assert.equal((await submit(full)).status, 401);
  assert.equal(account.mock.callCount(), 1);
});
