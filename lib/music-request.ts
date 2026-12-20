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

export function readRhyme(text: string) {
  const data = JSON.parse(text);
  if (
    data?.format !== "rhyme.score.v1" ||
    typeof data.prompt !== "string" ||
    typeof data.lyrics !== "string" ||
    typeof data.vocal !== "boolean" ||
    !Number.isFinite(data.seconds) ||
    data.seconds < 1
  )
    throw Error("Choose a Rhyme Protocol score file.");
  return {
    prompt: data.prompt.slice(0, 500),
    lyrics: data.lyrics.slice(0, 1500),
    seconds: Math.min(60, data.seconds),
    vocal: data.vocal,
    limited: data.prompt.length > 500 || data.lyrics.length > 1500 || data.seconds > 60,
  };
}
