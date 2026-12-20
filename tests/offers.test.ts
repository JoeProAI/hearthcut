import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { estimateVideos, allowance, bundle, takeUnit, returnUnit } from "../lib/offers";
import { commitGeneration, readAccount, grantAllowance, refundLiveJob } from "../lib/billing-store";
import { decodeGrant, planSandbox } from "../lib/plan-payments";
import { POST } from "../app/api/webhooks/plans/route";
import { signStripePayload } from "../lib/stripe-signature";
process.env.HEARTHCUT_BILLING_FILE = join(mkdtempSync(join(tmpdir(), "plans-")), "wallet.json");
delete process.env.DATABASE_URL;
delete process.env.NEON_DATABASE_URL;
test("10 image and 2 video limits are independent and never refill", () => {
  const a = [bundle("free", "welcome", 0, null)];
  for (let i = 0; i < 10; i++) assert.ok(takeUnit(a, "images"));
  assert.equal(takeUnit(a, "images"), null);
  assert.equal(allowance(a).videos, 2);
  assert.ok(takeUnit(a, "videos"));
  assert.ok(takeUnit(a, "videos"));
  assert.equal(takeUnit(a, "videos", Date.now() + 86400000), null);
});
test("monthly grants expire before packs and refunds stay in their original period", () => {
  const a = [
    bundle("free", "welcome", 0, null),
    bundle("boost", "pack", 0, null),
    bundle("creator", "first", 1, 10),
    bundle("pro", "second", 10, 20),
  ];
  assert.equal(takeUnit(a, "videos", 9)?.id, "first");
  returnUnit(a, "first", "videos");
  assert.deepEqual([allowance(a, 10).videos, allowance(a, 10).images], [106, 780]);
  assert.equal(allowance(a, 20).plan, "free");
  assert.equal(takeUnit(a, "images", 21)?.id, "pack");
});
test("replays, parallel purchases, parallel claims and duplicate refunds", async () => {
  const w = "firebase:preview";
  process.env.ENABLE_CREW_REFILL = "true";
  const first = await readAccount(w);
  assert.equal(first.starterCredits, 0);
  assert.equal(first.allowance.images, 10);
  const grants = await Promise.all([1, 2].map(() => grantAllowance(w, "boost", "cs_test", 0, null)));
  assert.equal(grants.filter(Boolean).length, 1);
  const uses = await Promise.all(Array.from({ length: 5 }, (_, i) => commitGeneration(w, "videos", "v" + i)));
  assert.equal(uses.filter((u) => u.ok).length, 4);
  await Promise.all([1, 2].map(() => refundLiveJob(w, "v0")));
  const last = await readAccount(w);
  assert.equal(last.allowance.videos, 3);
  assert.equal(last.allowance.images, 30);
  assert.equal(last.credits, 0);
  assert.equal((await readAccount("firebase:other")).allowance.videos, 2);
});
test("only a signed paid test invoice grants monthly units, once", async () => {
  const w = "firebase:monthly",
    now = Math.floor(Date.now() / 1000) - 1;
  const secret = "whsec_test_local";
  Object.assign(process.env, {
    ENABLE_PLAN_SANDBOX: "true",
    STRIPE_PLAN_TEST_KEY: "sk_test_fake",
    STRIPE_TEST_PRICE_CREATOR: "price_demo",
    STRIPE_PLAN_TEST_WEBHOOK_SECRET: secret,
    VERCEL_ENV: "production",
  });
  assert.equal(planSandbox(), false);
  process.env.VERCEL_ENV = "preview";
  const event = {
    livemode: false,
    type: "invoice.paid",
    data: {
      object: {
        id: "in_1",
        currency: "usd",
        created: now,
        status: "paid",
        billing_reason: "subscription_cycle",
        amount_paid: 900,
        parent: { subscription_details: { metadata: { studioUser: w, studioOffer: "creator" } } },
        lines: {
          has_more: false,
          data: [
            {
              quantity: 1,
              period: { start: now, end: now + 2592000 },
              pricing: { price_details: { price: "price_demo" } },
            },
          ],
        },
      },
    },
  };
  const body = JSON.stringify(event);
  const run = (signature: string) =>
    POST(
      new Request("https://example.org", {
        method: "POST",
        body,
        headers: { "stripe-signature": signature },
      }),
    );
  assert.equal((await run("invalid")).status, 400);
  for (const saved of [true, false])
    assert.equal((await (await run(signStripePayload(secret, body))).json()).saved, saved);
  const a = await readAccount(w);
  assert.equal(a.allowance.images, 210);
  assert.equal(a.allowance.videos, 27);
  assert.equal(a.entitlements.batchQueue, true);
  assert.equal(a.entitlements.priority, false);
  assert.equal(decodeGrant({ ...event, livemode: true }), null);
  event.data.object.amount_paid = 1;
  assert.equal(decodeGrant(event), null);
});

test("the planner quotes the cheapest first month for all slider values", () => {
  for (let count = 1; count <= 100; count++) {
    let best = Infinity;
    for (const [price, videos] of [
      [0, 2],
      [9, 27],
      [29, 102],
    ])
      for (let packs = 0; packs <= 25; packs++) {
        if (videos + 4 * packs >= count) best = Math.min(best, price + 3 * packs);
      }
    assert.equal(estimateVideos(count).dollars, best);
  }
});
