export const generationCost = {
  TextVideo: 2,
  ImageVideo: 2,
  TextImage: 1,
} as const;
export type Creation = keyof typeof generationCost;

export function isCreation(action: unknown): action is Creation {
  return typeof action === "string" && Object.hasOwn(generationCost, action);
}

// Only expose readiness, never image names, paths or credentials.
export function generationAvailability(
  env: Record<string, string | undefined> = process.env,
) {
  const ready = !!(
    env.ENABLE_STUDIO_SHOTS === "true" &&
    env.DAYTONA_API_KEY &&
    env.DAYTONA_WEIGHT_VOLUME_ID &&
    (env.NEON_DATABASE_URL || env.DATABASE_URL) &&
    env.STUDIO_BUCKET &&
    env.AWS_ACCESS_KEY_ID &&
    env.AWS_SECRET_ACCESS_KEY &&
    env.FIREBASE_PROJECT_ID && env.FIREBASE_APP_ID &&
    env.FIREBASE_SERVICE_ACCOUNT_JSON && env.FIREBASE_WEB_API_KEY
  );
  return {
    createVideo:
      ready && env.ENABLE_DAYTONA_VIDEO === "true" && !!env.HEARTHCUT_GPU_IMAGE,
    createImage:
      ready && env.ENABLE_DAYTONA_IMAGE === "true" && !!env.STUDIO_COMFY_IMAGE,
  };
}

export function validCreation(body: Record<string, unknown>) {
  const { action, seconds, sources, prompt, expected } = body;
  if (
    !isCreation(action) ||
    typeof prompt !== "string" ||
    !prompt.trim() ||
    prompt.length > 2000 ||
    prompt.includes("\0") ||
    !Array.isArray(sources) ||
    body.hd !== false ||
    body.comfy !== (action === "TextImage") ||
    seconds !== (action === "TextImage" ? 1 : 5) ||
    (expected !== 0 && expected !== generationCost[action])
  )
    return false;
  if (action !== "ImageVideo") return sources.length === 0;
  const source = sources[0];
  return (
    sources.length === 1 &&
    typeof source?.name === "string" &&
    /^[a-f0-9-]{36}\.(jpg|png|webp)$/.test(source.name) &&
    source.start === 0 &&
    source.end === 1
  );
}
