import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { POST as stripeWebhook } from "../app/api/webhooks/stripe/route";
import {
  CREDIT_PACKS,
  cashMultiple,
  creditPriceUsd,
  decideSettlement,
  emptyEntitlements,
  entitlementsFromPacks,
  packBonusVersusStarter,
  catalogLineItem,
  packById,
  quoteJob,
  stripePriceId,
} from "../lib/billing";
import { commitLiveJob, confirmTestCheckout, grantPack, openTestCheckout, readAccount } from "../lib/billing-store";
import { buildPlan } from "../lib/plan";
import { readCheckoutEvent, signStripePayload } from "../lib/stripe-signature";
import type { JobManifest } from "../lib/types";

process.env.HEARTHCUT_BILLING_FILE = path.join(mkdtempSync(path.join(tmpdir(), "hearthcut-bill-")), "billing.json");

function manifest(stages: JobManifest["stages"]): JobManifest {
  return {
    projectName: "Crew Reel",
    aspect: "1:1",
    fps: 30,
    clips: [
      {
        id: "v1",
        name: "Bars",
        track: "video",
        start: 0,
        inPoint: 0,
        outPoint: 2,
        hasAudio: false,
        grade: { contrast: 1, saturation: 1, sharpen: 0 },
        volume: 1,
      },
    ],
    captions: [],
    stages,
    beatMarkers: [],
  };
}

test("pack prices and bonus credits match the published packs", () => {
  assert.deepEqual(
    CREDIT_PACKS.map((pack) => [pack.id, pack.priceUsd, pack.credits]),
    [
      ["starter", 9, 50],
      ["studio", 29, 200],
      ["batch", 99, 800],
    ],
  );
  const studio = packById("studio");
  const batch = packById("batch");
  assert.ok(studio && batch);
  assert.ok(studio.credits >= 150 * 1.3);
  assert.ok(packBonusVersusStarter(batch) > 0.4 && packBonusVersusStarter(batch) < 0.5);
  assert.equal(creditPriceUsd(2), 0.36);
  assert.equal(creditPriceUsd(12), 2.16);
});

test("live checkout uses the catalog price ids and lets env override them", () => {
  assert.equal(stripePriceId("starter"), "price_1Uo666G21OXgrh3fLzGoeZNC");
  assert.equal(stripePriceId("studio"), "price_1Uo668G21OXgrh3fRIokm8I0");
  assert.equal(stripePriceId("batch"), "price_1Uo66AG21OXgrh3fQUmKf30h");
  const starter = catalogLineItem("starter");
  assert.equal(starter["line_items[0][price]"], "price_1Uo666G21OXgrh3fLzGoeZNC");
  assert.equal(starter["line_items[0][quantity]"], "1");
  assert.equal("line_items[0][price_data][currency]" in starter, false);
  const previous = process.env.STRIPE_PRICE_BATCH;
  process.env.STRIPE_PRICE_BATCH = "not-a-price";
  try {
    assert.equal(stripePriceId("batch"), "price_1Uo66AG21OXgrh3fQUmKf30h");
    process.env.STRIPE_PRICE_BATCH = "price_overrideBatch1";
    assert.equal(catalogLineItem("batch")["line_items[0][price]"], "price_overrideBatch1");
  } finally {
    if (previous === undefined) delete process.env.STRIPE_PRICE_BATCH;
    else process.env.STRIPE_PRICE_BATCH = previous;
  }
});

test("quotes the three credit bands and the free starter list", () => {
  const finish = quoteJob({ stages: ["square-frame", "loudnorm-mix"] });
  assert.equal(finish.credits, 2);
  assert.equal(finish.freeEligible, true);
  assert.equal(finish.spotLowUsd, 0.03);
  assert.equal(finish.spotHighUsd, 0.17);

  const post = quoteJob({ stages: ["rife", "upscale"], picks: { interp: "rife-426", upscale: "seedvr2-3b" } });
  assert.equal(post.credits, 6);
  assert.equal(post.freeEligible, true);

  const sharp = quoteJob({ stages: ["upscale"], picks: { upscale: "seedvr2-7b" } });
  assert.equal(sharp.credits, 6);
  assert.equal(sharp.freeEligible, false);

  const generate = quoteJob({ stages: ["ltx-2.5", "comfy-v2v"] });
  assert.equal(generate.credits, 12);
  assert.equal(generate.freeEligible, false);
  assert.equal(generate.spotHighUsd, 2.84);

  const fourK = quoteJob({ stages: ["loudnorm-mix"], delivery: "2160" });
  assert.equal(fourK.freeEligible, false);
  assert.equal(fourK.fourK, true);
});

test("free starter renders add the corner mark and paid renders do not", () => {
  const marked = buildPlan(manifest(["square-frame", "loudnorm-mix"]), 5, { watermark: true });
  assert.match(marked.ffmpegScript, /HEARTHCUT/);
  assert.match(marked.ffmpegScript, /x=w-text_w-28:y=22/);
  const clean = buildPlan(manifest(["square-frame", "loudnorm-mix"]), 5, { watermark: false });
  assert.equal(clean.ffmpegScript.includes("text='HEARTHCUT'"), false);
  const paid = buildPlan(manifest(["ltx-2.5"]), 5);
  assert.equal(paid.ffmpegScript.includes("text='HEARTHCUT'"), false);
});

test("blocks a live pass that the bay cannot afford", async () => {
  const quote = quoteJob({ stages: ["ltx-2.5"] });
  const blocked = decideSettlement(quote, { credits: 11, freeStarterJobs: 3, entitlements: emptyEntitlements() });
  assert.equal(blocked.ok, false);
  if (blocked.ok) return;
  assert.match(blocked.error, /credit pack/);
  const committed = await commitLiveJob("user:broke", quote, "job-broke");
  assert.equal(committed.ok, false);
  const account = await readAccount("user:broke");
  assert.equal(account.freeStarterJobs, 3);
  assert.equal(account.credits, 0);
});

test("a free starter job is spent once and a paid balance covers the next one", async () => {
  const quote = quoteJob({ stages: ["square-frame"] });
  const first = await commitLiveJob("user:crew", quote, "job-free");
  assert.equal(first.ok, true);
  if (!first.ok) return;
  assert.equal(first.mode, "free");
  assert.equal(first.watermark, true);
  assert.equal((await readAccount("user:crew")).freeStarterJobs, 2);
  await grantPack("user:crew", "starter", "cs_seed_crew");
  const second = await commitLiveJob("user:crew", quote, "job-a");
  const third = await commitLiveJob("user:crew", quote, "job-b");
  assert.equal(second.ok && second.mode, "free");
  assert.equal(third.ok && third.mode, "free");
  const paid = await commitLiveJob("user:crew", quote, "job-paid");
  assert.equal(paid.ok, true);
  if (!paid.ok) return;
  assert.equal(paid.mode, "paid");
  assert.equal(paid.watermark, false);
  assert.equal(paid.credits, 2);
  assert.equal((await readAccount("user:crew")).freeStarterJobs, 0);
  assert.equal((await readAccount("user:crew")).credits, 48);
});

test("checkout session grants are idempotent", async () => {
  const first = await grantPack("user:hook", "studio", "cs_live_once");
  const second = await grantPack("user:hook", "studio", "cs_live_once");
  assert.equal(first.replay, false);
  assert.equal(second.replay, true);
  assert.equal(first.account.credits, 200);
  assert.equal(second.account.credits, 200);
  assert.equal(second.account.entitlements.batchQueue, true);
  assert.equal(second.account.entitlements.comfyImport, false);
  assert.equal(entitlementsFromPacks(["batch"]).priority, true);

  const opened = await openTestCheckout("user:testpack", "batch");
  const confirmed = await confirmTestCheckout("user:testpack", opened.sessionId);
  const again = await confirmTestCheckout("user:testpack", opened.sessionId);
  assert.equal(confirmed.replay, false);
  assert.equal(again.replay, true);
  assert.equal(again.account.credits, 800);
});

test("the stripe webhook verifies the signature and credits a paid session once", async () => {
  const previous = process.env.STRIPE_WEBHOOK_SECRET;
  process.env.STRIPE_WEBHOOK_SECRET = "whsec_hearthcut_test";
  try {
    const payload = JSON.stringify({
      type: "checkout.session.completed",
      data: {
        object: {
          id: "cs_webhook_once",
          payment_status: "paid",
          metadata: { packId: "starter", workspaceId: "user:webhook" },
          client_reference_id: "user:webhook",
        },
      },
    });
    const signature = signStripePayload(process.env.STRIPE_WEBHOOK_SECRET, payload);
    const call = () =>
      stripeWebhook(
        new Request("http://127.0.0.1/api/webhooks/stripe", {
          method: "POST",
          headers: { "stripe-signature": signature },
          body: payload,
        }),
      );
    const first = await call();
    const second = await call();
    assert.equal(first.status, 200);
    assert.equal(second.status, 200);
    const body = (await second.json()) as { replay: boolean; credits: number };
    assert.equal(body.replay, true);
    assert.equal(body.credits, 50);
    assert.equal((await readAccount("user:webhook")).credits, 50);

    const unpaid = JSON.stringify({
      type: "checkout.session.completed",
      data: { object: { id: "cs_unpaid", payment_status: "unpaid", metadata: { packId: "starter", workspaceId: "user:webhook" } } },
    });
    const parsed = readCheckoutEvent(unpaid);
    assert.equal(parsed?.fulfill, false);
    const bad = await stripeWebhook(
      new Request("http://127.0.0.1/api/webhooks/stripe", {
        method: "POST",
        headers: { "stripe-signature": "t=1,v1=deadbeef" },
        body: payload,
      }),
    );
    assert.equal(bad.status, 400);
    assert.equal((await readAccount("user:webhook")).credits, 50);
  } finally {
    if (previous === undefined) delete process.env.STRIPE_WEBHOOK_SECRET;
    else process.env.STRIPE_WEBHOOK_SECRET = previous;
  }
});

test("owner multiple compares credit price with spot cost", () => {
  const quote = quoteJob({ stages: ["square-frame"] });
  const revenue = creditPriceUsd(quote.credits);
  const multiple = cashMultiple(revenue, quote.spotHighUsd);
  assert.ok(multiple !== null && multiple > 2);
});
