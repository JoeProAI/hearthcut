import {aceReady} from "@/lib/ace";
import { canTestPlan } from "@/lib/plan-payments";
import { generationAvailability } from "@/lib/generation";
import { hostedReady } from "@/lib/studio-access";
import { shotAvailability } from "@/lib/shot-config";
import { songVideoAvailability } from "@/lib/song-video";
import { ipKey, watermarkEnabled } from "@/lib/crew";
import { allowBurst } from "@/lib/limits";
import { auth, verifyShortSession, firebaseConfig, firebaseWorkspace, workspaceIdFrom } from "@/lib/workspace";
import { crewStatus, readAccount } from "@/lib/billing-store";
import { cookies } from "next/headers";
export async function GET(r: Request) {
  const w = await workspaceIdFrom(r);
  const owner = "id" in w && w.owner === true;
  const firebase = firebaseConfig();
  const crew = !owner && "id" in w && w.person && process.env.ENABLE_X_CREW === "true"
    ? await crewStatus(w.id) : null;
  return Response.json(
    {
      owner,
      crew,
      openCrew: !!firebase && process.env.ENABLE_X_CREW === "true" &&
        process.env.ENABLE_OPEN_CREW === "true" && hostedReady(false, process.env, true),
      music: (owner || !!crew?.music) && aceReady(),
      history: process.env.ENABLE_BACKGROUND_RENDERS === "true",
      refill: false,
      sandboxPlans: (["boost", "creator", "pro"] as const).every(canTestPlan),
      watermark: watermarkEnabled(),
      songVideo: songVideoAvailability(),
      firebase,
      google: process.env.ENABLE_FIREBASE_GOOGLE === "true",
      enabled: !!firebase,
      signedIn: "id" in w,
      paidHosted: !!firebase && hostedReady(owner, process.env, false),
      hosted: !!firebase && hostedReady(owner, process.env, !!crew),
      ...(firebase ? shotAvailability() : { flashVsr: false, shots: false, comfy: false }),
      ...generationAvailability(),
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
export async function POST(r: Request) {
  const fail = (status: number, error: string) => Response.json({ error }, { status });
  if (
    r.headers.get("origin") !== new URL(r.url).origin ||
    !r.headers.get("content-type")?.startsWith("application/json")
  )
    return fail(403, "Invalid request.");
  const body = await r.json().catch(() => null);
  const jar = await cookies();
  if (body?.logout === true) {
    jar.delete("hc_session");
    return Response.json({ ok: true });
  }
  if (!firebaseConfig()) return fail(503, "Sign in is unavailable.");
  if (typeof body?.idToken !== "string" || body.idToken.length > 8192) return fail(400, "Invalid sign in.");
  const ip = ipKey(r);
  if (ip && !(await allowBurst("login", ip, 20)))
    return fail(429, "Please wait a minute before trying again.");
  let expiresIn = 5 * 86400 * 1000;
  let session: string, workspace;
  try {
    const service = auth();
    const admin = !!process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    const claims = admin ? await service.verifyIdToken(body.idToken, true) : await verifyShortSession(body.idToken);
    if (claims.firebase.sign_in_provider === "google.com" && process.env.ENABLE_FIREBASE_GOOGLE !== "true")
      return fail(403, "Use email sign in.");
    workspace = firebaseWorkspace(claims);
    if (!workspace || !Number.isFinite(claims.auth_time) || Date.now() / 1000 - claims.auth_time > 300)
      return fail(403, "Verify your email and sign in again.");
    if (admin) session = await service.createSessionCookie(body.idToken, { expiresIn });
    else {
      expiresIn = Math.floor((claims.exp * 1000 - Date.now()) / 1000) * 1000;
      if (expiresIn <= 0 || body.idToken.length > 3800) return fail(401, "Please sign in again.");
      session = body.idToken;
    }
  } catch {
    return fail(401, "Unable to verify this sign in. Please try again.");
  }
  try {
    await readAccount(workspace.id);
  } catch {
    return fail(503, "Credit account unavailable. Please try again later.");
  }
  jar.set("hc_session", session, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: expiresIn / 1000,
    path: "/",
  });
  return Response.json({ ok: true });
}
