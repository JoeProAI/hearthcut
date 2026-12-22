import { offers, type Offer } from "./offers";
import { GPU_CLASSES } from "./models";

const hourly = GPU_CLASSES.find((g) => g.id === "rtx-pro-6000")!.usdPerHourHigh;
export const gpuMicros = (seconds: number) => Math.ceil((seconds * hourly * 1e6) / 3600);
// Reserve both full 15 minute sandbox lifetimes, even if no retry is needed.
export const holdMicros = gpuMicros(900) * 2;
export function pilotLimit(raw: string | null | undefined = process.env.FREE_GPU_PILOT_USD) {
  return typeof raw === "string" && /^\d{1,3}(\.\d{1,2})?$/.test(raw) ? Math.min(500000000, Math.round(Number(raw) * 1e6)) : 0;
}
export function canReserve(used: number, limit = pilotLimit()) {
  return Number.isSafeInteger(limit) && limit > 0 && Number.isSafeInteger(used) && used >= 0 && used + holdMicros <= limit;
}
export function canSponsor(used: number, micros: number, limit = pilotLimit()) {
  return Number.isSafeInteger(limit) && limit > 0 && Number.isSafeInteger(used) && used >= 0 && Number.isSafeInteger(micros) && micros > 0 &&
    used + micros <= Math.min(50_000_000, limit);
}
export function economics(id: Offer, imageUsd: number, videoUsd: number, otherUsd = 0) {
  if (![imageUsd, videoUsd, otherUsd].every((x) => Number.isFinite(x) && x >= 0)) throw Error("Invalid cost");
  const p = offers[id];
  const fees = p.dollars ? Math.ceil(p.dollars * 2.9) + 30 + (p.monthly ? Math.ceil(p.dollars * 0.7) : 0) : 0;
  const cost = p.images * imageUsd + p.videos * videoUsd + fees / 100 + otherUsd;
  const contribution = p.dollars - cost;
  const margin = p.dollars ? contribution / p.dollars : null;
  return { cost, contribution, margin, passes: margin !== null && margin >= 0.6 };
}
export function meetsMargin(id: Offer, env: Record<string, string | undefined> = process.env) {
  const prices = ["STUDIO_IMAGE_COST_USD", "STUDIO_VIDEO_COST_USD", "STUDIO_OTHER_COST_USD"].map((k) =>
    Number(env[k]),
  );
  if (!prices.every((p) => Number.isFinite(p) && p > 0)) return false;
  return economics(id, prices[0], prices[1], prices[2]).passes;
}
