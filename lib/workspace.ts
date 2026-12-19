import { verifiedOwner } from "./studio-access";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { getIdentity } from "../cursor/identity";

export function auth() {
  const { SUPABASE_URL: url, SUPABASE_ANON_KEY: key } = process.env;
  return url && key
    ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }).auth
    : null;
}
export async function workspaceIdFrom(
  request: Request,
): Promise<{ id: string; person: boolean; owner?: boolean } | { error: string }> {
  const service = auth();
  if (service) {
    const token = (await cookies()).get("hc_session")?.value;
    const user = token && (await service.getUser(token)).data.user;
    if (user && !user.is_anonymous) return { id: "supabase:" + user.id, person: true, owner: verifiedOwner(user) };
  } else {
    const identity = await getIdentity(request);
    if (identity.verified && identity.sub && (!identity.simulated || process.env.NODE_ENV !== "production"))
      return { id: identity.sub, person: identity.kind === "person" && !identity.simulated };
  }
  return { error: "Sign in to open this bay's credits." };
}
