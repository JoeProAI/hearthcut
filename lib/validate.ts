import { BLENDS, LOOKS, TRANSITIONS, normalizeEffects } from "./timeline";
import { assertKnownPicks } from "./models";
import { STAGE_IDS } from "./types";
import type { AspectId, Grade, JobManifest, ManifestCaption, ManifestClip, StageId, TrackId } from "./types";

const ASPECTS = new Set<AspectId>(["1:1", "9:16", "16:9"]);
const STAGES = new Set<string>(STAGE_IDS);

export function validateManifest(input: unknown): { ok: true; manifest: JobManifest } | { ok: false; error: string } {
  if (!input || typeof input !== "object") return fail("Manifest must be an object.");
  const body = input as Record<string, unknown>;
  const projectName = cleanName(body.projectName, "Untitled Reel", 80);
  const aspect = body.aspect;
  if (!ASPECTS.has(aspect as AspectId)) return fail("Aspect must be 1:1, 9:16, or 16:9.");
  const fps = body.fps;
  if (fps !== 30 && fps !== 60) return fail("FPS must be 30 or 60.");
  if (!Array.isArray(body.clips) || body.clips.length === 0) return fail("Add at least one clip.");
  if (body.clips.length > 32) return fail("A reel can hold 32 clips.");
  const clips: ManifestClip[] = [];
  for (const raw of body.clips) {
    const clip = validateClip(raw);
    if ("error" in clip) return fail(clip.error);
    clips.push(clip);
  }
  const video = clips.filter((clip) => clip.track === "video");
  if (video.length === 0) return fail("Add a video clip before rendering.");
  const videoDuration = video.reduce((total, clip) => total + (clip.outPoint - clip.inPoint), 0);
  if (videoDuration > 300) return fail("Timeline video is capped at 300 seconds.");
  const stages = validateStages(body.stages);
  if ("error" in stages) return fail(stages.error);
  const beatMarkers = validateBeats(body.beatMarkers);
  if ("error" in beatMarkers) return fail(beatMarkers.error);
  const captions = validateCaptions(body.captions);
  if ("error" in captions) return fail(captions.error);
  const creditCapUsd = body.creditCapUsd;
  if (creditCapUsd !== undefined && (typeof creditCapUsd !== "number" || !Number.isFinite(creditCapUsd) || creditCapUsd <= 0)) {
    return fail("Credit cap must be a positive number.");
  }
  const picks = assertKnownPicks(body.modelPicks);
  if ("error" in picks) return fail(picks.error);
  const delivery = body.delivery === undefined ? "1080" : body.delivery;
  if (delivery !== "1080" && delivery !== "2160") return fail("Delivery must be 1080 or 2160.");
  return {
    ok: true,
    manifest: {
      projectName,
      aspect: aspect as AspectId,
      fps,
      clips,
      captions,
      stages,
      beatMarkers,
      contactSheet: body.contactSheet === true,
      coverFrame: body.coverFrame === true,
      creditCapUsd: typeof creditCapUsd === "number" ? creditCapUsd : undefined,
      modelPicks: picks.picks,
      delivery,
    },
  };
}

function validateClip(raw: unknown): ManifestClip | { error: string } {
  if (!raw || typeof raw !== "object") return { error: "Each clip must be an object." };
  const body = raw as Record<string, unknown>;
  const track = body.track;
  if (track !== "video" && track !== "audio") return { error: "Clip track must be video or audio." };
  const inPoint = number(body.inPoint);
  const outPoint = number(body.outPoint);
  const start = number(body.start);
  if (inPoint === null || outPoint === null || start === null) return { error: "Clip times must be finite numbers." };
  if (inPoint < 0 || outPoint <= inPoint) return { error: "Clip out point must follow the in point." };
  const duration = outPoint - inPoint;
  if (duration < 0.25 || duration > 180) return { error: "Each clip must run between 0.25 and 180 seconds." };
  for (const [key, choices] of [["transitionIn", TRANSITIONS], ["blendMode", BLENDS], ["look", LOOKS]] as const) {
    const value = body[key];
    if (value !== undefined && (typeof value !== "string" || !Object.hasOwn(choices, value)))
      return { error: "Choose a listed transition, blend and film look." };
  }
  for (const key of ["transitionDuration", "grain", "vignette"]) {
    if (body[key] !== undefined && number(body[key]) === null)
      return { error: "Transition length, grain and vignette must be numbers." };
  }
  const grade = validateGrade(body.grade);
  if ("error" in grade) return grade;
  const volume = body.volume === undefined ? 1 : number(body.volume);
  if (volume === null || volume < 0 || volume > 1.5) return { error: "Volume must sit between 0 and 1.5." };
  return {
    id: cleanName(body.id, "clip", 40),
    name: cleanName(body.name, track === "video" ? "Picture" : "Audio", 120),
    track: track as TrackId,
    start,
    inPoint,
    outPoint,
    width: optionalDimension(body.width),
    height: optionalDimension(body.height),
    hasAudio: body.hasAudio === true,
    grade,
    volume,
    ...(track === "video" ? normalizeEffects(body) : {}),
  };
}

function validateGrade(raw: unknown): Grade | { error: string } {
  if (raw === undefined) return { contrast: 1, saturation: 1, sharpen: 0 };
  if (!raw || typeof raw !== "object") return { error: "Grade must be an object." };
  const body = raw as Record<string, unknown>;
  const contrast = number(body.contrast);
  const saturation = number(body.saturation);
  const sharpen = number(body.sharpen);
  if (contrast === null || saturation === null || sharpen === null) return { error: "Grade values must be finite numbers." };
  if (contrast < 0.5 || contrast > 2 || saturation < 0 || saturation > 2 || sharpen < 0 || sharpen > 1) {
    return { error: "Grade is outside the deck range." };
  }
  return { contrast, saturation, sharpen };
}

function validateStages(raw: unknown): StageId[] | { error: string } {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) return { error: "Stages must be a list." };
  if (raw.length > STAGE_IDS.length) return { error: "Too many pipeline stages." };
  const stages: StageId[] = [];
  for (const entry of raw) {
    if (typeof entry !== "string" || !STAGES.has(entry)) return { error: `Unknown stage ${String(entry)}.` };
    if (!stages.includes(entry as StageId)) stages.push(entry as StageId);
  }
  return stages;
}

function validateBeats(raw: unknown): number[] | { error: string } {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) return { error: "Beat markers must be a list of times." };
  if (raw.length > 400) return { error: "Beat markers are capped at 400." };
  const beats: number[] = [];
  for (const entry of raw) {
    const value = number(entry);
    if (value === null || value < 0 || value > 10000) return { error: "A beat marker is outside the reel." };
    beats.push(value);
  }
  return beats;
}

function validateCaptions(raw: unknown): ManifestCaption[] | { error: string } {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) return { error: "Captions must be a list." };
  if (raw.length > 8) return { error: "Captions are capped at 8." };
  const captions: ManifestCaption[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") return { error: "Each caption must be an object." };
    const body = entry as Record<string, unknown>;
    const start = number(body.start);
    const end = number(body.end);
    if (start === null || end === null || end <= start) return { error: "Caption timing is invalid." };
    const text = typeof body.text === "string" ? body.text.replace(/\s+/g, " ").trim().slice(0, 120) : "";
    if (!text) continue;
    captions.push({ text, start, end });
  }
  return captions;
}

function cleanName(value: unknown, fallback: string, max: number): string {
  if (typeof value !== "string") return fallback;
  const cleaned = value.replace(/[\u0000-\u001f]/g, "").trim().slice(0, max);
  return cleaned || fallback;
}

function number(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return value;
}

function optionalDimension(value: unknown): number | undefined {
  const parsed = number(value);
  if (parsed === null || parsed < 2 || parsed > 8192) return undefined;
  return parsed;
}

function fail(error: string): { ok: false; error: string } {
  return { ok: false, error };
}
