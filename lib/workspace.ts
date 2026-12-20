import { verifiedOwner } from "./studio-access";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth, type DecodedIdToken } from "firebase-admin/auth";
import { cookies } from "next/headers";
import { getIdentity } from "../cursor/identity";

export function firebaseConfig(env: Record<string, string | undefined> = process.env) {
  const { FIREBASE_PROJECT_ID: projectId, FIREBASE_WEB_API_KEY: apiKey, FIREBASE_APP_ID: appId } = env;
  if (!projectId || !apiKey || !appId || !(env.NEON_DATABASE_URL || env.DATABASE_URL)) return null;
  return { projectId, apiKey, appId, authDomain: env.FIREBASE_AUTH_DOMAIN || projectId + ".firebaseapp.com" };
}
export function auth() {
  const config = firebaseConfig();
  if (!config) throw Error("Authentication is not configured");
  const app = getApps().find((a) => a.name === "studio");
  if (app) return getAuth(app);
  if (!process.env.FIREBASE_SERVICE_ACCOUNT_JSON) return getAuth(initializeApp({ projectId: config.projectId }, "studio"));
  const account = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON!);
  if (account.project_id !== config.projectId) throw Error("Firebase project mismatch");
  return getAuth(initializeApp({ credential: cert(account), projectId: config.projectId }, "studio"));
}
// Without an admin key, accept only a current Firebase token and recheck
// the live account. Never extend this session beyond the token expiry.
export async function verifyShortSession(token: string) {
  const claims = await auth().verifyIdToken(token);
  if (!firebaseWorkspace(claims)) throw Error("Unverified account");
  const response = await fetch("https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=" +
    encodeURIComponent(firebaseConfig()!.apiKey), {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idToken: token }), cache: "no-store",
    redirect: "error", signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw Error("Account unavailable");
  const user = (await response.json()).users?.[0];
  if (!currentAccount(claims, user)) throw Error("Account changed");
  return claims;
}
export function currentAccount(claims: Pick<DecodedIdToken, "uid" | "email" | "auth_time">,
  user?: { localId?: string; email?: string; emailVerified?: boolean; disabled?: boolean; validSince?: string }) {
  return !!user && user.localId === claims.uid && !!claims.email && user.email === claims.email &&
    user.emailVerified === true && !user.disabled && claims.auth_time >= Number(user.validSince ?? 0);
}
export function firebaseWorkspace(
  user: Pick<DecodedIdToken, "email" | "email_verified" | "uid" | "firebase">,
) {
  const provider = user.firebase?.sign_in_provider;
  if (
    !user.uid ||
    !user.email ||
    user.email_verified !== true ||
    !["google.com", "password"].includes(provider)
  )
    return null;
  return { id: "firebase:" + user.uid, person: true, owner: verifiedOwner(user) };
}
export async function workspaceIdFrom(
  request: Request,
): Promise<{ id: string; person: boolean; owner?: boolean } | { error: string }> {
  if (firebaseConfig()) {
    const token = (await cookies()).get("hc_session")?.value;
    if (token) {
      try {
        const workspace = firebaseWorkspace(process.env.FIREBASE_SERVICE_ACCOUNT_JSON
          ? await auth().verifySessionCookie(token, true) : await verifyShortSession(token));
        if (workspace) return workspace;
      } catch {
        /* Expired, invalid and revoked sessions must sign in again. */
      }
    }
  } else if (process.env.NODE_ENV !== "production") {
    const identity = await getIdentity(request);
    if (identity.verified && identity.sub)
      return { id: identity.sub, person: identity.kind === "person" && !identity.simulated };
  }
  return { error: "Sign in to use Studio credits." };
}
