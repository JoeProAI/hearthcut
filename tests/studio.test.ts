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
import { museBody, personalMuse, router, validJob } from "../lib/openrouter";
import { refillAmount, type LedgerEntry } from "../lib/billing-store";

const sample = {
  kind: "video" as const,
  count: 5,
  prompt: "Night sky",
  ratio: "16:9",
  size: "2048x1152",
  images: [],
  videos: [],
  audios: [],
};
test("Personal keys use OpenRouter only. Ignore foreign polling and output links", async () => {
  const real = globalThis.fetch,
    paths: string[] = [];
  globalThis.fetch = async (url, init) => {
    paths.push(String(url));
    assert.equal(new Headers(init?.headers).get("authorization"), "Bearer sample");
    assert.equal(init?.redirect, "error");
    assert.equal(init?.credentials, "omit");
    assert.equal(init?.cache, "no-store");
    if (paths.length === 1) {
      assert.deepEqual(JSON.parse(String(init?.body)), {
        model: "meta/muse-video-2",
        task: "generate",
        duration: 5,
        prompt: "Night sky",
        aspect_ratio: "16:9",
        resolution: "720p",
      });
      return Response.json({ id: "abc", polling_url: "https://example.org/" });
    }
    if (paths.length === 2) return Response.json({ status: "completed", unsigned_urls: ["https://example.org/"] });
    return new Response("video");
  };
  try {
    const result = await personalMuse("sample", sample, new AbortController().signal, () => {});
    assert.equal(await result[0].text(), "video");
    assert.deepEqual(
      paths,
      ["videos", "videos/abc", "videos/abc/content?index=0"].map((x) => "https://openrouter.ai/api/v1/" + x),
    );
    assert.throws(() => router("sample").poll("../key"));
    assert.equal(validJob(["abc"]), false);
  } finally {
    globalThis.fetch = real;
  }
});
test("Image generation uses the Images API and returns PNG bytes", async () => {
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    assert.equal(String(url), "https://openrouter.ai/api/v1/images");
    const body = JSON.parse(String(init?.body));
    assert.deepEqual(body, {
      model: "meta/muse-image-2",
      prompt: "Night sky",
      aspect_ratio: "16:9",
      resolution: "2K",
      output_format: "png",
      response_format: "b64_json",
      n: 1,
      input_references: [{ type: "image_url", image_url: { url: "data:image/png;base64,test" } }],
    });
    return Response.json({ data: [{ b64_json: "iVBORw0KGgo=" }] });
  };
  try {
    const out = await personalMuse(
      "sample",
      { ...sample, kind: "image", count: 1, images: ["data:image/png;base64,test"] },
      new AbortController().signal,
      () => {},
    );
    assert.equal(out[0].type, "image/png");
    assert.equal(out[0].size, 8);
  } finally {
    globalThis.fetch = real;
  }
});
test("Reject mixed sources for an extension and validate reference payloads", () => {
  assert.throws(() => museBody({ ...sample, previous: "a", videos: ["b"] }));
  assert.throws(() => museBody({ ...sample, kind: "image", count: 11 }));
  const body = museBody({ ...sample, previous: "a", audios: ["b"] });
  assert.equal("task" in body && body.task, "extend");
  assert.deepEqual(body.input_references, [
    { type: "video_url", video_url: { url: "a" } },
    { type: "audio_url", audio_url: { url: "b" } },
  ]);
});
test("Server refuses old key forwarding and browser Authorization headers", async () => {
  const old = { ...process.env };
  try {
    Object.assign(process.env, { ENABLE_HOSTED_MUSE: "true", DATABASE_URL: "disabled", OPENROUTER_API_KEY: "fake" });
    for (const header of ["x-meta-key", "authorization"]) {
      const result = await muse(
        new Request("https://example.org/api/muse", {
          method: "POST",
          headers: { origin: "https://example.org", [header]: "blocked" },
          body: "{}",
        }),
      );
      assert.equal(result.status, 403);
    }
  } finally {
    process.env = old;
  }
});
test("Refill only restores a used starter balance to two on a later UTC day", () => {
  const entry: LedgerEntry = { kind: "starter", credits: -2, id: "a", note: "test", at: "2026-12-18T23:59:00.000Z" };
  const next = "2026-12-19";
  const refill = (starterCredits: number, ledger: LedgerEntry[]) => refillAmount({ starterCredits, ledger }, next);
  assert.equal(refill(0, []), 0);
  assert.equal(refill(0, [entry]), 2);
  assert.equal(refill(1, [entry]), 1);
  assert.equal(refill(4, [entry]), 0);
  assert.equal(refill(0, [entry, { ...entry, kind: "refill", at: next }]), 0);
  assert.equal(refill(0, [{ ...entry, at: next }]), 0);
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
