import test from "node:test";
import { SHOT_DIRECTION_LIMIT } from "../lib/shot-direction";
import assert from "node:assert/strict";

test("Launch Crew Muse requests settle according to the selected billing mode", async (t) => {
  const env = process.env;
  process.env = {
    ...env, ENABLE_X_CREW: "true", ENABLE_HOSTED_MUSE: "true",
    OPENROUTER_API_KEY: "test", DATABASE_URL: "test", STUDIO_BUCKET: "test",
    AWS_ACCESS_KEY_ID: "test", AWS_SECRET_ACCESS_KEY: "test",
  };
  t.after(() => { process.env = env; });

  const paid = t.mock.fn(async (..._args: unknown[]) => ({ ok: true }));
  const sample = t.mock.fn(async () => ({ ok: true }));
  const submit = t.mock.method(globalThis, "fetch", async () => Response.json({ id: "video" }));
  // Replace external dependencies before loading the route in this isolated test process.
  for (const [path, exports] of Object.entries({
    "../lib/workspace": { workspaceIdFrom: async () => ({ id: "crew", person: true, owner: false }) },
    "../lib/media": { storage: () => ({ get: async (name: string) => name }) },
    "../lib/billing-store": {
      crewStatus: async () => ({ image: true, video: true }),
      commitLiveJob: paid, reserveSample: sample,
    },
  })) {
    const id = require.resolve(path);
    const original = require.cache[id];
    require.cache[id] = { id, loaded: true, exports } as NodeModule;
    t.after(() => {
      if (original) require.cache[id] = original;
      else delete require.cache[id];
    });
  }
  const { POST } = await import("../app/api/muse/route");
  const render = (isSample: boolean, credits: number, count = 5, prompt = "Ocean waves") =>
    POST(new Request("https://studio.test/api/muse", {
      method: "POST", headers: { origin: "https://studio.test" },
      body: JSON.stringify({
        hosted: true, kind: "video", prompt, ratio: "16:9",
        count, units: count, sample: isSample, credits,
      }),
    }));

  const long = "a".repeat(SHOT_DIRECTION_LIMIT);
  const overflow = await render(false, 5, 5, long + "a");
  assert.equal(overflow.status, 400);
  assert.match((await overflow.json()).error, /16,000/);
  assert.equal(submit.mock.callCount(), 0);
  assert.equal(paid.mock.callCount(), 0);
  assert.equal(sample.mock.callCount(), 0);
  assert.equal((await render(false, 5)).status, 200);
  assert.equal(paid.mock.callCount(), 1);
  assert.equal(paid.mock.calls[0].arguments[3], 5);
  assert.equal(sample.mock.callCount(), 0);
  assert.equal((await render(false, 0)).status, 400);
  assert.equal((await render(true, 5)).status, 400);
  assert.equal((await render(true, 0, 6)).status, 403);
  process.env.ENABLE_HOSTED_MUSE = "false";
  const denied = await render(false, 5);
  assert.equal(denied.status, 403);
  assert.deepEqual(await denied.json(), { error: "Select your personal key for additional Muse renders." });
  assert.equal((await render(true, 0)).status, 200);
  assert.equal(sample.mock.callCount(), 1);
  assert.equal(paid.mock.callCount(), 1);
  assert.equal(submit.mock.callCount(), 2);
  assert.equal((await render(true, 0, 5, long)).status, 200);
  assert.equal(submit.mock.callCount(), 3);
  assert.equal(JSON.parse(String(submit.mock.calls[2].arguments[1]?.body)).prompt, long);
});
