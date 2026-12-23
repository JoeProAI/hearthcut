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

// The ACE worker enables forced instrumental mode only for empty lyrics.
// A tagged arrangement stays on the regular lyrics path without singable lines.
export const soundtracks = [
  {
    name: "Pacific Drift",
    bpm: 104,
    style:
      "Sunset surf film, widescreen indie electronica in D major. Open with a muted electric guitar playing a rising three note motif through a tape echo. Let warm analog bass answer it. Bring in a dry live kick, brushed snare and loose shaker, then pull them back for a breath before the wave. Return with octave guitars and a wide shimmering synth chord. Keep the center clear for narration. Natural dynamics, no singing, speech or vocal samples.",
    tags: [
      "[Intro - muted guitar]",
      "[Build - shaker and bass]",
      "[Break]",
      "[Drop - full drums and octave guitar]",
      "[Outro - tape echo]",
    ],
  },
  {
    name: "Last train",
    bpm: 86,
    style:
      "Late night jazz soul in F minor. Close felt piano plays a descending figure over a lazy upright bass. Dusty rim clicks just behind the beat, soft kick, fingers on strings. A restrained horn answers the piano once, then the kit drops out for the final suspended chord. Intimate room tone, warm low mids, spare center for dialogue. No singing, speech or vocal textures.",
    tags: [
      "[Intro - felt piano]",
      "[Verse - upright bass and rim clicks]",
      "[Horn solo]",
      "[Break]",
      "[Outro - piano]",
    ],
  },
  {
    name: "After the storm",
    bpm: 76,
    style:
      "Intimate coastal film score in B minor. A solo cello bows a short ascending theme above a repeating felt piano pulse. Violas quietly gather in counterpoint. Leave a breath before the theme opens into a luminous D major string chord with a single low drum. Let piano harmonics ring out in a real hall. Preserve bow texture and headroom. No choir, voices or synthetic risers.",
    tags: [
      "[Intro - cello]",
      "[Build - layered strings]",
      "[Break]",
      "[Climax - strings and low drum]",
      "[Outro - piano]",
    ],
  },
  {
    name: "Night sprint",
    bpm: 144,
    style:
      "Night skate edit, sparse half time trap in G minor. Start on a clipped metallic bell motif. A tuned sliding sub answers the last note. Tight dry snare and skittering hats with occasional triplet fills. Cut to a half beat of silence before the kick returns under a distorted octave double. Punchy clean transients, controlled mono bass, hard stop on the last hit. No ad libs, rap, chants or speech.",
    tags: [
      "[Intro - bell riff]",
      "[Build - snare and hats]",
      "[Break]",
      "[Drop - sub and kick]",
      "[Outro - hard stop]",
    ],
  },
];
export function arrangement(index: number, seconds: number) {
  const t = soundtracks[index]?.tags ?? soundtracks[0].tags;
  return (seconds < 6 ? [t[3]] : seconds <= 15 ? [t[0], t[3], t[4]] : t).join("\n");
}
export function tagsOnly(text: string) {
  return (
    !!text.trim() &&
    text.length <= 1500 &&
    text
      .trim()
      .split(/\r?\n/)
      .every(
        (line) =>
          !line.trim() ||
          (/^\[[^\[\]\r\n]+\]$/.test(line.trim()) &&
            !!line.trim().slice(1, -1).trim() &&
            !/^\[\s*instrumental\s*\]$/i.test(line.trim())),
      )
  );
}
