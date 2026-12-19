import { test } from "node:test";
import assert from "node:assert/strict";
import { museQuote } from "../lib/muse";
import { shotQuote } from "../lib/shots";
import { POST as muse } from "../app/api/muse/route";
import { POST as shot } from "../app/api/shot/route";
import { storage } from "../lib/media";

test("Muse metering includes both references and a continuation", () => {
  assert.deepEqual(museQuote("video", 5, [4, 5], 6), { input: 15, units: 20, credits: 20, usd: 1.6 });
  assert.equal(museQuote("video", 5, [], 5).credits, 10);
  assert.equal(museQuote("video", 5, [4.25]).credits, 10);
  assert.equal(museQuote("image", 5).credits, 1);
  assert.equal(museQuote("image", 6).credits, 2);
  assert.equal(museQuote("image", 10).usd, 0.1);
});
test("Invalid provider units cannot become a quote", () => {
  for (const seconds of [3, 31, NaN, 4.5]) assert.throws(() => museQuote("video", seconds));
  for (const input of [[-1], [NaN], [31], [3], [4, 4, 4, 4, 4, 4]]) assert.throws(() => museQuote("video", 4, input));
  assert.throws(() => museQuote("video", 5, [26], 5));
  assert.throws(() => museQuote("image", 1, [5]));
  assert.throws(() => museQuote("image", 11));
});
test("Shot pricing is isolated from whole reel pricing", () => {
  assert.equal(shotQuote("Retake", false).quote.credits, 2);
  assert.equal(shotQuote("Bridge", true).quote.credits, 3);
  assert.equal(shotQuote("Extend", false).quote.freeEligible, true);
  assert.equal(shotQuote("SeedVR2", false).quote.credits, 4);
  assert.equal(shotQuote("RIFE", false).quote.credits, 1);
  assert.equal(shotQuote("RIFE", false).quote.freeEligible, true);
});
test("Hosted Muse and studio spot launches default closed", async () => {
  delete process.env.ENABLE_HOSTED_MUSE;
  delete process.env.ENABLE_STUDIO_SHOTS;
  const request = () => new Request("http://localhost/api", { method: "POST", body: JSON.stringify({ hosted: true }) });
  assert.equal((await shot(request())).status, 409);
  assert.equal((await muse(request())).status, 403);
});
test("Storage rejects external URLs and signs a workspace scoped, write once PUT", async () => {
  process.env.STUDIO_BUCKET = "example";
  process.env.AWS_ACCESS_KEY_ID = "test";
  process.env.AWS_SECRET_ACCESS_KEY = "test";
  process.env.AWS_REGION = "us-east-1";
  const name = crypto.randomUUID() + ".mp4";
  const store = storage("studio-a");
  assert.throws(() => store.get("https://example.org/x.mp4"));
  const url = new URL(await store.put(name, 1234));
  assert.match(url.searchParams.get("X-Amz-SignedHeaders")!, /if-none-match/);
  assert.match(url.searchParams.get("X-Amz-SignedHeaders")!, /content-length/);
  assert.notEqual(url.pathname, new URL(await storage("studio-b").get(name)).pathname);
});
test("BYOK sends JSON to Meta, hashes the workspace and binds polling to the key", async () => {
  process.env.STUDIO_BUCKET = "example";
  const real = globalThis.fetch;
  let called = 0;
  globalThis.fetch = async (url, init) => {
    called++;
    assert.equal(String(url), "https://api.meta.ai/v1/videos");
    assert.equal(new Headers(init?.headers).get("authorization"), "Bearer test-token");
    const data = JSON.parse(String(init?.body));
    assert.match(data.safety_identifier, /^[a-f0-9]{64}$/);
    assert.equal(data.model, "muse-video-2.0");
    assert.equal(data.duration, 5);
    return Response.json({ id: "video_123" });
  };
  try {
    const send = (body: unknown, key: string) =>
      muse(
        new Request("http://localhost/api/muse", {
          method: "POST",
          headers: { "x-meta-key": key },
          body: JSON.stringify(body),
        }),
      );
    const result = await send({ kind: "video", prompt: "Night sky", count: 5, ratio: "16:9", units: 5 }, "test-token");
    const ticket = await result.json();
    assert.equal(ticket.id, "video_123");
    assert.equal(JSON.stringify(ticket).includes("test-token"), false);
    assert.equal((await send(ticket, "other")).status, 403);
    assert.equal(called, 1);
  } finally {
    globalThis.fetch = real;
  }
});

test("daily fuse defaults to 100 and fails closed for invalid settings", async () => {
  const { dailyCap, ipKey } = await import("../lib/crew");
  delete process.env.DAILY_FREE_CREDIT_CAP;
  assert.equal(dailyCap(), 100);
  process.env.DAILY_FREE_CREDIT_CAP = "invalid";
  assert.equal(dailyCap(), 0);
  process.env.VERCEL = "1";
  const ip = (headers: Record<string, string>) => ipKey(new Request("https://studio.dollargif.com", { headers }));
  assert.equal(ip({ "x-forwarded-for": "192.0.2.1" }), null);
  assert.equal(ip({ "x-vercel-forwarded-for": "2001:db8::1" }), ip({ "x-vercel-forwarded-for": "2001:db8:0::1" }));
  delete process.env.VERCEL;
  delete process.env.DAILY_FREE_CREDIT_CAP;
});
test("simulated development viewer cannot claim free GPU time", async () => {
  Object.assign(process.env, {
    ENABLE_STUDIO_SHOTS: "true",
    HEARTHCUT_GPU_IMAGE: "test",
    DAYTONA_API_KEY: "test",
    DAYTONA_WEIGHT_VOLUME_ID: "test",
    DATABASE_URL: "postgres://localhost/unused",
  });
  try {
    const res = await shot(
      new Request("http://localhost/api/shot", {
        method: "POST",
        body: JSON.stringify({
          action: "Retake",
          hd: false,
          seconds: 5,
          prompt: "City at dawn",
          sources: [{ start: 0, end: 5 }],
          expected: 0,
        }),
      }),
    );
    assert.equal(res.status, 401);
  } finally {
    for (const k of [
      "ENABLE_STUDIO_SHOTS",
      "HEARTHCUT_GPU_IMAGE",
      "DAYTONA_API_KEY",
      "DAYTONA_WEIGHT_VOLUME_ID",
      "DATABASE_URL",
    ])
      delete process.env[k];
  }
});
