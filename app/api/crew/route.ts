import { createHash } from "node:crypto";
import { hostedReady } from "@/lib/studio-access";
import { workspaceIdFrom } from "@/lib/workspace";
import { validInvite } from "@/lib/invites";
import { claimInvite } from "@/lib/billing-store";
import { ipKey } from "@/lib/crew";
import { allowBurst } from "@/lib/limits";

export async function POST(r: Request) {
  const fail = (status: number, error: string) => Response.json({ error }, { status });
  if (process.env.ENABLE_X_CREW !== "true" || r.headers.get("origin") !== new URL(r.url).origin ||
      !r.headers.get("content-type")?.startsWith("application/json")) return fail(403, "Launch Crew is closed.");
  const w = await workspaceIdFrom(r);
  if (!("id" in w) || !w.person || !w.id.startsWith("firebase:")) return fail(401, "Verify your email first.");
  const ip = ipKey(r);
  if (!ip || !(await allowBurst("login", "invite:" + ip, 6))) return fail(429, "Try again later.");
  const open = process.env.ENABLE_OPEN_CREW === "true";
  if (open && !hostedReady(false, process.env, true)) return fail(503, "Free samples are temporarily unavailable.");
  const code = open ? "crew:" + createHash("sha256").update("open-v1:" + w.id).digest("hex")
    : validInvite((await r.json().catch(() => null))?.token);
  if (!code) return fail(409, "This invitation is unavailable.");
  try {
    if (await claimInvite(w.id, code)) return Response.json({ ok: true });
  } catch {
    // A concurrent redemption may have won the unique session ID.
  }
  return fail(409, "Could not join. Refresh to check your account.");
}
