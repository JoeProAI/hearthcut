export type MusicRequest = { prompt: string; lyrics: string; bpm: number; seconds: number };
export function musicRequest(raw: unknown): MusicRequest | null {
  if (!raw || typeof raw !== "object") return null;
  const { prompt, lyrics, bpm, seconds } = raw as MusicRequest;
  if (
    typeof prompt !== "string" ||
    !prompt.trim() ||
    prompt.length > 650 ||
    typeof lyrics !== "string" ||
    lyrics.length > 1500 ||
    !Number.isInteger(bpm) ||
    bpm < 60 ||
    bpm > 170 ||
    !Number.isFinite(seconds) ||
    seconds < 2 ||
    seconds > 60
  )
    return null;
  return { prompt: prompt.trim(), lyrics: lyrics.trim(), bpm, seconds };
}
