import { getIdentity } from "../cursor/identity";

export async function workspaceIdFrom(request: Request): Promise<{ id: string } | { error: string }> {
  const identity = await getIdentity(request);
  if (!identity.verified || !identity.sub) return { error: "Sign in to open this bay's credits." };
  return { id: identity.sub };
}
