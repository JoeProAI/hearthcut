import { DEFAULT_CREDIT_CAP_USD } from "./models";

/** Server cap never rises above the product maximum of $5. Operators may lower it. */
export function serverCreditCap(): number {
  const raw = process.env.HEARTHCUT_CREDIT_CAP_USD;
  if (!raw) return DEFAULT_CREDIT_CAP_USD;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_CREDIT_CAP_USD;
  return Math.min(DEFAULT_CREDIT_CAP_USD, parsed);
}

export function resolveCreditCap(requested?: number): number {
  const server = serverCreditCap();
  if (requested === undefined || !Number.isFinite(requested)) return server;
  return Math.min(server, Math.max(0.01, requested));
}
