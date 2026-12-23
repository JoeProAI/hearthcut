// Use only the server response from Firebase Admin. No client metadata or request claims.
export function verifiedOwner(
  user: { email?: string; email_verified?: boolean; is_anonymous?: boolean },
  allowed = process.env.STUDIO_OWNER_EMAIL,
) {
  return !!(
    allowed?.trim() &&
    user.email_verified === true &&
    !user.is_anonymous &&
    user.email?.toLowerCase() === allowed.trim().toLowerCase()
  );
}

export function hostedReady(owner: boolean, env: Record<string, string | undefined> = process.env, invited = false) {
  return !!(
    ((invited && env.ENABLE_X_CREW === "true") || env.ENABLE_HOSTED_MUSE === "true" || (owner && env.ENABLE_TEAM_MUSE === "true")) &&
    env.OPENROUTER_API_KEY &&
    (env.NEON_DATABASE_URL || env.DATABASE_URL) &&
    env.STUDIO_BUCKET &&
    env.AWS_ACCESS_KEY_ID &&
    env.AWS_SECRET_ACCESS_KEY
  );
}
