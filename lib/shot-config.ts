// Only boolean availability crosses the session boundary.
export function shotAvailability(env: Record<string, string | undefined> = process.env) {
  const ready = !!(
    env.ENABLE_STUDIO_SHOTS === "true" &&
    env.DAYTONA_API_KEY &&
    env.DAYTONA_WEIGHT_VOLUME_ID &&
    env.STUDIO_BUCKET && env.AWS_ACCESS_KEY_ID && env.AWS_SECRET_ACCESS_KEY &&
    (env.NEON_DATABASE_URL || env.DATABASE_URL)
  );
  return {
    flashVsr: ready && !!env.HEARTHCUT_GPU_IMAGE && env.ENABLE_FLASHVSR === "true",
    shots: ready && !!env.HEARTHCUT_GPU_IMAGE,
    comfy: !!(
      ready &&
      env.ENABLE_COMFY_SHOTS === "true" &&
      env.STUDIO_COMFY_IMAGE
    ),
  };
}
