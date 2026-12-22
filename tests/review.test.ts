import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { quoteJob } from "../lib/billing";
import { commitLiveJob, grantPack, readAccount, refundLiveJob, reserveUpload } from "../lib/billing-store";
import { checkoutOrigin } from "../lib/checkout-origin";
import { rejectedRender } from "../lib/openrouter";
import { captureIndex } from "../lib/timeline";

process.env.HEARTHCUT_BILLING_FILE = join(mkdtempSync(join(tmpdir(), "studio-review-")), "billing.json");

test("upload reservations serialize concurrent requests and isolate workspaces", async () => {
  const chunk = 512 * 1024 ** 2;
  const attempts = await Promise.all(Array.from({ length: 12 }, () => reserveUpload("full", chunk)));
  assert.equal(attempts.filter(Boolean).length, 10);
  assert.equal(await reserveUpload("full", 1), false);
  assert.equal(await reserveUpload("full", -chunk), false);
  assert.equal(await reserveUpload("other", chunk), true);
});

test("confirmed policy rejections refund the original paid job once", async () => {
  const rejection = { error: { code: "content_policy_violation" } };
  for (const status of [200, 400, 422]) assert.ok(rejectedRender(status, rejection));
  assert.ok(rejectedRender(200, { status: "failed" }));
  assert.equal(rejectedRender(502, rejection), false);
  assert.equal(rejectedRender(408, { status: "failed" }), false);
  assert.equal(rejectedRender(200, { status: "processing" }), false);
  const { account } = await grantPack("paid", "studio", "seed");
  const quote = { ...quoteJob({ stages: ["ltx-2.5"] }), freeEligible: false, credits: 2 };
  assert.ok((await commitLiveJob("paid", quote, "render", 2)).ok);
  assert.equal((await readAccount("paid")).credits, account.credits - 2);
  await Promise.all([refundLiveJob("paid", "render"), refundLiveJob("paid", "render")]);
  assert.equal((await readAccount("paid")).credits, account.credits);
});

test("recording follows absolute deadlines across early ticks and stalls", () => {
  for (let i = 1; i <= 600; i++) {
    assert.equal(captureIndex(i / 60, 60), i);
    assert.equal(captureIndex(i / 60 - 0.0005, 60), i);
  }
  assert.equal(captureIndex(0.5, 30), 15);
  assert.equal(captureIndex(0.51, 30), 15);
});

test("production builds use only the trusted deployment for preview returns", () => {
  const env = { NODE_ENV: "production", VERCEL_ENV: "preview", VERCEL_URL: "studio-pr.vercel.app" };
  const origin = (values = env) => checkoutOrigin("https://untrusted.invalid", "sk_test_", values);
  assert.equal(origin(), "https://studio-pr.vercel.app");
  assert.equal(origin({ ...env, VERCEL_URL: "studio.vercel.app@evil.invalid" }), null);
  assert.equal(origin({ ...env, VERCEL_URL: "" }), null);
  assert.equal(checkoutOrigin("", "live", env), null);
  assert.equal(origin({ ...env, VERCEL_ENV: "production" }), "https://studio.dollargif.com");
});
