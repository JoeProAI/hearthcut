// Use only the server response from Supabase auth.getUser. No client metadata or request claims.
export function verifiedOwner(
  user: { email?: string; email_confirmed_at?: string; is_anonymous?: boolean },
  allowed = process.env.STUDIO_OWNER_EMAIL,
) {
  return !!(
    allowed?.trim() &&
    user.email_confirmed_at &&
    !user.is_anonymous &&
    user.email?.toLowerCase() === allowed.trim().toLowerCase()
  );
}

export function hostedReady(owner: boolean, env: Record<string, string | undefined> = process.env) {
  return !!(
    (env.ENABLE_HOSTED_MUSE === "true" || (owner && env.ENABLE_TEAM_MUSE === "true")) &&
    env.OPENROUTER_API_KEY &&
    env.DATABASE_URL &&
    env.STUDIO_BUCKET &&
    env.AWS_ACCESS_KEY_ID &&
    env.AWS_SECRET_ACCESS_KEY
  );
}
