import { workspaceIdFrom } from "@/lib/workspace";
import { aceReady, renderMusic } from "@/lib/ace";
import { musicRequest } from "@/lib/music-request";
import { reserveOwnerRun } from "@/lib/billing-store";
import { allowBurst } from "@/lib/limits";
export const maxDuration = 800;
export async function POST(r: Request) {
  const fail = (error: string, status: number) => Response.json({ error }, { status });
  if (
    new URL(r.url).origin !== r.headers.get("origin") ||
    !r.headers.get("content-type")?.startsWith("application/json")
  )
    return fail("Invalid request.", 403);
  const w = await workspaceIdFrom(r);
  if (!("id" in w) || !w.person || !w.owner) return fail("Owner preview only.", 403);
  if (!aceReady()) return fail("ACE Step is awaiting a verified render.", 503);
  const req = musicRequest(await r.json().catch(() => null));
  if (!req) return fail("Check the lyrics, prompt and timing.", 400);
  if (!(await allowBurst("render", w.id, 2))) return fail("Wait a minute before trying again.", 429);
  const debit = await reserveOwnerRun(w, crypto.randomUUID(), "ACE Step", Math.ceil(req.seconds / 15) * 2, 0);
  if (!debit.ok) return fail(debit.error, 429);
  try {
    const result = await renderMusic(w.id, req);
    return Response.json({ url: result.url }, { headers: { "cache-control": "private, no-store" } });
  } catch {
    return fail("Music render failed. Your previous tracks are still here.", 502);
  }
}
