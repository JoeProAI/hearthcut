import { createHash } from "node:crypto";
// Upstash is a burst guard. The transaction in Neon is authoritative for spend.
export async function allowBurst(scope: "login" | "render", key: string, limit: number) {
  const custom = !!(process.env.UPSTASH_REDIS_REST_URL || process.env.UPSTASH_REDIS_REST_TOKEN);
  const url = custom ? process.env.UPSTASH_REDIS_REST_URL : process.env.KV_REST_API_URL,
    token = custom ? process.env.UPSTASH_REDIS_REST_TOKEN : process.env.KV_REST_API_TOKEN;
  if (!url && !token) return true;
  if (!url?.startsWith("https://") || !token) return false;
  const bucket = Math.floor(Date.now() / 60000);
  const name = "studio:" + scope + ":" + bucket + ":" + createHash("sha256").update(key).digest("hex");
  try {
    const r = await fetch(url.replace(/\/$/, "") + "/pipeline", {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      redirect: "error",
      signal: AbortSignal.timeout(2500),
      body: JSON.stringify([
        ["INCR", name],
        ["EXPIRE", name, 120],
      ]),
    });
    if (!r.ok) return false;
    const [count, expiration] = await r.json();
    return (
      Number.isSafeInteger(count.result) &&
      count.result > 0 &&
      count.result <= limit &&
      expiration.result === 1
    );
  } catch {
    return false;
  }
}
