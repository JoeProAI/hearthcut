import { LTX_LENGTH_ERROR } from "./shot-direction";
import postgres from "postgres";
import { refundLiveJob } from "./billing-store";
import { storage } from "./media";
let db: ReturnType<typeof postgres> | undefined;
function pool() {
  if (!(process.env.NEON_DATABASE_URL || process.env.DATABASE_URL)) throw Error("Postgres unavailable");
  return (db ??= postgres((process.env.NEON_DATABASE_URL || process.env.DATABASE_URL)!, { prepare: false, max: 3, idle_timeout: 3 }));
}
export async function beginRender(workspace: string, id: string, action: string, output: string) {
  await pool()`INSERT INTO studio_renders (workspace,id,action,output) VALUES (${workspace},${id},${action},${output})`;
}
export async function finishRender(workspace: string, id: string, success: boolean, tooLong = false) {
  if (!success) await refundLiveJob(workspace, id, true);
  await pool()`UPDATE studio_renders SET stage=${success ? "Ready" : tooLong ? "Direction too long" : "Failed"},finished_at=now() WHERE workspace=${workspace} AND id=${id} AND finished_at IS NULL`;
}
export async function renderList(workspace: string, id: string | null) {
  const sql = pool();
  const rows =
    await sql`SELECT id,action,stage,output,created_at,finished_at,created_at < now()-interval '20 minutes' AS expired FROM studio_renders
 WHERE workspace=${workspace} ${id ? sql`AND id=${id}` : sql``} ORDER BY created_at DESC LIMIT 20`;
  return Promise.all(
    rows.map(async (row) => {
      if (!row.finished_at && row.expired) {
        // Recover completed objects or refund abandoned jobs after the maximum worker lifetime.
        const ok = await storage(workspace).completed(row.output);
        await finishRender(workspace, row.id, ok);
        row.stage = ok ? "Ready" : "Failed";
      }
      return {
        id: row.id,
        action: row.action,
        created: row.created_at,
        stage: row.stage === "Direction too long" ? "Failed" : row.stage,
        ...(row.stage === "Direction too long" ? { error: LTX_LENGTH_ERROR } : {}),
        url: row.stage === "Ready" ? await storage(workspace).get(row.output) : undefined,
      };
    }),
  );
}
