import { resolveModelPicks } from "./models";
import type { ModelPicks, StageId } from "./types";

export const FREE_STARTER_JOBS = 3;
export const STARTER_PACK_USD = 9;
export const STARTER_PACK_CREDITS = 50;

export type PackId = "starter" | "studio" | "batch";
export type CreditBand = "finish" | "post" | "generate";

export interface CreditPack {
  id: PackId;
  name: string;
  priceUsd: number;
  credits: number;
  bonus: string;
  detail: string;
  /** Live Stripe Price on the JoeProAI HearthCut account. Not a secret. */
  priceId: string;
}

export interface Entitlements {
  watermarkFree: boolean;
  fourK: boolean;
  fullModels: boolean;
  batchQueue: boolean;
  priority: boolean;
  comfyImport: boolean;
}

export interface JobQuote {
  band: CreditBand;
  label: string;
  credits: number;
  /** Catalog Daytona spot range for this band, in USD. */
  spotLowUsd: number;
  spotHighUsd: number;
  freeEligible: boolean;
  fourK: boolean;
  note: string;
}

export const CREDIT_PACKS: CreditPack[] = [
  {
    id: "starter",
    name: "Starter Pack",
    priceUsd: 9,
    credits: 50,
    bonus: "Base rate",
    detail: "Watermark off, 4K cloud delivery, full model list.",
    priceId: "price_1Uo666G21OXgrh3fLzGoeZNC",
  },
  {
    id: "studio",
    name: "Studio Pack",
    priceUsd: 29,
    credits: 200,
    bonus: "~30% bonus",
    detail: "Starter unlocks plus a multi-clip batch queue.",
    priceId: "price_1Uo668G21OXgrh3fRIokm8I0",
  },
  {
    id: "batch",
    name: "Batch / Agency Pack",
    priceUsd: 99,
    credits: 800,
    bonus: "~45% bonus",
    detail: "Studio unlocks plus a priority queue and custom ComfyUI JSON.",
    priceId: "price_1Uo66AG21OXgrh3fQUmKf30h",
  },
];

const PRICE_ENV: Record<PackId, "STRIPE_PRICE_STARTER" | "STRIPE_PRICE_STUDIO" | "STRIPE_PRICE_BATCH"> = {
  starter: "STRIPE_PRICE_STARTER",
  studio: "STRIPE_PRICE_STUDIO",
  batch: "STRIPE_PRICE_BATCH",
};

/** Catalog price for Checkout. Env overrides win when they look like a Stripe price id. */
export function stripePriceId(id: PackId): string {
  const fallback = packById(id)?.priceId ?? "";
  const fromEnv = typeof process === "undefined" ? undefined : process.env?.[PRICE_ENV[id]];
  if (typeof fromEnv === "string" && /^price_[A-Za-z0-9]+$/.test(fromEnv)) return fromEnv;
  return fallback;
}

/** Checkout line item that references a catalog price. Do not also send price_data. */
export function catalogLineItem(id: PackId): Record<string, string> {
  return {
    "line_items[0][quantity]": "1",
    "line_items[0][price]": stripePriceId(id),
  };
}

const BANDS: Record<CreditBand, { credits: number; spotLowUsd: number; spotHighUsd: number; label: string }> = {
  finish: { credits: 2, spotLowUsd: 0.03, spotHighUsd: 0.17, label: "FFmpeg + audio / 1:1" },
  post: { credits: 6, spotLowUsd: 0.2, spotHighUsd: 0.85, label: "RIFE, upscale, matte" },
  generate: { credits: 12, spotLowUsd: 0.26, spotHighUsd: 2.84, label: "LTX-2.5 / Wan / Bernini" },
};

export function packById(id: string): CreditPack | undefined {
  return CREDIT_PACKS.find((pack) => pack.id === id);
}

export function starterRateUsd(): number {
  return STARTER_PACK_USD / STARTER_PACK_CREDITS;
}

export function packBonusVersusStarter(pack: CreditPack): number {
  const parity = pack.priceUsd * (STARTER_PACK_CREDITS / STARTER_PACK_USD);
  return pack.credits / parity - 1;
}

export function creditPriceUsd(credits: number, packId: PackId = "starter"): number {
  const pack = packById(packId) ?? CREDIT_PACKS[0];
  return (credits * pack.priceUsd) / pack.credits;
}

export function cashMultiple(revenueUsd: number, spotUsd: number): number | null {
  if (!Number.isFinite(spotUsd) || spotUsd <= 0) return null;
  return revenueUsd / spotUsd;
}

export function entitlementsFromPacks(packIds: PackId[]): Entitlements {
  const studio = packIds.includes("studio") || packIds.includes("batch");
  const batch = packIds.includes("batch");
  const any = packIds.length > 0;
  return {
    watermarkFree: any,
    fourK: any,
    fullModels: any,
    batchQueue: studio,
    priority: batch,
    comfyImport: batch,
  };
}

export function emptyEntitlements(): Entitlements {
  return entitlementsFromPacks([]);
}

export function quoteJob(input: {
  stages: StageId[];
  picks?: Partial<ModelPicks> | null;
  delivery?: "1080" | "2160";
}): JobQuote {
  const stages = input.stages;
  const picks = resolveModelPicks(input.picks);
  const fourK = input.delivery === "2160";
  const generate = stages.includes("ltx-2.5") || stages.includes("comfy-v2v");
  const post = stages.includes("rife") || stages.includes("upscale");
  const band: CreditBand = generate ? "generate" : post ? "post" : "finish";
  const spec = BANDS[band];
  const blocks: string[] = [];
  if (generate) blocks.push("Generation and VFX edits are paid passes.");
  if (fourK) blocks.push("4K cloud delivery needs a pack.");
  if (stages.includes("rife") && picks.interp !== "rife-426") blocks.push("Free interpolation is RIFE 4.26.");
  if (stages.includes("upscale") && picks.upscale !== "seedvr2-3b" && picks.upscale !== "flashvsr") {
    blocks.push("Free upscale is SeedVR2 3B or FlashVSR.");
  }
  if (stages.includes("comfy-v2v") && picks.matte !== "birefnet") blocks.push("Free matting is BiRefNet.");
  const freeEligible = blocks.length === 0;
  const note = freeEligible
    ? "Eligible for a free Crew starter job. The cloud render carries a corner mark."
    : blocks[0];
  return {
    band,
    label: spec.label,
    credits: spec.credits,
    spotLowUsd: spec.spotLowUsd,
    spotHighUsd: spec.spotHighUsd,
    freeEligible,
    fourK,
    note,
  };
}

export interface SettleDecision {
  ok: true;
  mode: "free" | "paid";
  credits: number;
  watermark: boolean;
}

export function decideSettlement(
  quote: JobQuote,
  balance: { credits: number; freeStarterJobs: number; entitlements: Entitlements },
): SettleDecision | { ok: false; error: string } {
  if (quote.freeEligible && balance.freeStarterJobs > 0) {
    return { ok: true, mode: "free", credits: 0, watermark: true };
  }
  if (quote.fourK && !balance.entitlements.fourK) {
    return { ok: false, error: "4K cloud delivery needs a credit pack. Dry-run and 1080 WebM stay free." };
  }
  if (!quote.freeEligible && !balance.entitlements.fullModels) {
    return {
      ok: false,
      error: "This pass needs a credit pack. Free Crew covers FFmpeg and audio, RIFE 4.26, SeedVR2 3B, FlashVSR, and BiRefNet.",
    };
  }
  if (balance.credits < quote.credits) {
    return { ok: false, error: `Need ${quote.credits} credits. This bay has ${balance.credits}.` };
  }
  return { ok: true, mode: "paid", credits: quote.credits, watermark: false };
}
