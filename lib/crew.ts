import {canSponsor,holdMicros} from "./pilot";
import type { TransactionSql } from "postgres";
import { createHash } from "node:crypto";
import { isIP } from "node:net";

export function watermarkEnabled() {
  return process.env.FREE_WATERMARK_ENABLED === "true";
}
export function dailyCap() {
  const raw = process.env.DAILY_FREE_CREDIT_CAP ?? "100";
  return /^\d+$/.test(raw) && Number.isSafeInteger(Number(raw)) ? Number(raw) : 0;
}
export function ipKey(request: Request) {
  if (process.env.VERCEL !== "1") return null;
  const ip = request.headers.get("x-vercel-forwarded-for")?.trim();
  if (!ip || !isIP(ip)) return null;
  const normalized = isIP(ip) === 6 ? new URL("http://[" + ip + "]").hostname : ip;
  return createHash("sha256").update(normalized).digest("hex");
}
export class CrewLimit extends Error {}
export async function reserveCrew(sql: TransactionSql, workspace: string, ip: string, job: string, credits: number, gpu = true) {
  // Serialize only free reservations. Read the clock after waiting for concurrent transactions.
  await sql`select pg_advisory_xact_lock(731004, 10)`;
  const [row] = await sql`WITH t AS (SELECT clock_timestamp() AS now)
 SELECT t.now,
 COALESCE(sum(c.credits) FILTER (WHERE NOT c.refunded AND c.claimed_at>=date_trunc('day',t.now,'UTC')),0)::int AS used,
 count(*) FILTER (WHERE c.workspace=${workspace} AND c.claimed_at>t.now-interval '10 minutes')::int AS account,
 count(*) FILTER (WHERE c.ip_hash=${ip} AND c.claimed_at>t.now-interval '10 minutes')::int AS network
 FROM t LEFT JOIN studio_free_claims c ON c.claimed_at>=t.now-interval '24 hours' GROUP BY t.now`;
  if (row.used + credits > dailyCap())
    throw new CrewLimit("Daily free credit limit reached. Try after midnight UTC, use paid credits or choose BYOK.");
  if (row.account >= 5 || row.network >= 15)
    throw new CrewLimit("Free GPU rate limit reached. Try again in 10 minutes or use paid credits.");
  {
    // Keep a permanent allowance for each text only Muse request, including retries.
    const micros = gpu ? holdMicros : credits === 1 ? 20_000 : 500_000;
    const [budget] = await sql`SELECT COALESCE(sum((entry->>'micros')::bigint),0)::text AS used
      FROM studio_entries WHERE id LIKE 'pilot:%'`;
    if (!budget || typeof budget.used !== "string" || !/^\d+$/.test(budget.used) || !canSponsor(Number(budget.used), micros))
      throw new CrewLimit("Free launch budget reached. Browser tools and personal keys are still available.");
    await sql`INSERT INTO studio_entries(id,workspace,entry)
      VALUES(${"pilot:"+job},${workspace},${JSON.stringify({micros,pending:gpu})}::text::jsonb)`;
  }
  await sql`INSERT INTO studio_free_claims(job,workspace,ip_hash,credits,claimed_at) VALUES(${job},${workspace},${ip},${credits},${row.now})`;
}
