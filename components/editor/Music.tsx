"use client";
import { useEffect, useRef, useState } from "react";
import { analyzeVideo, direction } from "@/engine/direction";
import { rate, scores, scoreWave, type compose } from "@/engine/score";
import { arrangement, tagsOnly, soundtracks, readRhyme } from "@/lib/music-request";
import { detectBeats } from "@/lib/beats";
import type { EditorController } from "./use-editor";

type Score = ReturnType<typeof compose>;
type Take = { score: Score; url: string; name: string; id: number };

export function Music({ api, done }: { api: EditorController; done: () => void }) {
  const target =
    api.selection?.track === "audio"
      ? api.selection.clip
      : api.audioClips.length === 1
        ? api.audioClips[0]
        : undefined;
  const start = api.audioClips.find((c) => c.id === target?.id)?.start ?? api.audioClips.at(-1)?.end ?? 0;
  const videoSpan = Math.max(0, (api.videoClips.at(-1)?.end ?? 0) - start);
  const duration = target ? target.outPoint - target.inPoint : videoSpan || 12;
  const [seconds, setSeconds] = useState(Math.min(60, duration));
  const [prompt, write] = useState(""),
    [lyrics, verse] = useState(""),
    [mode, setMode] = useState<"tags" | "vocal" | "instrumental">("tags"),
    [customTags, setTags] = useState<string | null>(null),
    [preset, choosePreset] = useState(0);
  const [style, pick] = useState(0),
    [bpm, tempo] = useState<number>(112),
    [drop, cue] = useState(0);
  const [sample, setSample] = useState(false);
  const [ready, available] = useState(false),
    [cloud, host] = useState(false);
  const [takes, save] = useState<Take[]>([]),
    [index, select] = useState(0);
  const [pending, wait] = useState(""),
    [error, say] = useState(""),
    [analysis, report] = useState("");
  const player = useRef<HTMLAudioElement>(null),
    worker = useRef<Worker | null>(null),
    serial = useRef(0);
  const urls = useRef<string[]>([]),
    controller = useRef<AbortController | null>(null);
  const track = takes[index];
  const tagged = cloud && mode === "tags";
  const tags = customTags ?? arrangement(preset, seconds);
  const words = tagged ? tags : mode === "vocal" ? lyrics : "";
  const invalid =
    cloud &&
    (!prompt.trim() || seconds < 2 || (sample && seconds > 15) || (tagged ? !tagsOnly(tags) : mode === "vocal" && !lyrics.trim()));
  useEffect(() => {
    const abort = new AbortController();
    controller.current = abort;
    const check = () =>
      fetch("/api/session", { signal: abort.signal, cache: "no-store" })
        .then((r) => r.json())
        .then((s) => {
          setSample(!!s.crew && !s.owner);
          if (s.crew && s.music) setSeconds(n => Math.min(15,n));
          available(!!s.music);
          host(!!s.music);
        })
        .catch(() => {
          available(false);
          host(false);
        });
    void check();
    window.addEventListener("studio-auth", check);
    const list = urls.current;
    return () => {
      abort.abort();
      worker.current?.terminate();
      list.splice(0).forEach((url) => URL.revokeObjectURL(url));
      window.removeEventListener("studio-auth", check);
    };
  }, []);
  function describe(text: string) {
    write(text);
    const plan = direction(text, style);
    pick(plan.style);
    tempo(plan.bpm);
  }
  async function scan() {
    wait("Reading your edit…");
    say("");
    api.pause();
    try {
      const info = await analyzeVideo(
        api.videoClips.map((c) => ({ ...c, url: api.assetFor(c.assetId)?.url })),
        start,
        Math.min(videoSpan, 60),
        controller.current!.signal,
      );
      setSeconds(Math.min(videoSpan, 60));
      cue(info.drop);
      if (!prompt.trim()) describe(info.mood);
      else if (!/\d+\s*bpm/i.test(prompt)) tempo(scores[direction(info.mood).style].bpm);
      report(
        info.mood + (info.drop ? " · Strongest change at " + info.drop.toFixed(2) + "s" : " · Steady shot"),
      );
    } catch (e) {
      say((e as Error).message);
    } finally {
      wait("");
    }
  }
  function keep(score: Score, label: string) {
    if (controller.current?.signal.aborted) return;
    const url = URL.createObjectURL(new Blob([scoreWave(score)], { type: "audio/wav" }));
    const id = ++serial.current;
    urls.current.unshift(url);
    if (urls.current.length > 4) URL.revokeObjectURL(urls.current.pop()!);
    save((current) => [
      { id, score, url, name: label + " " + bpm + " BPM " + id + ".wav" },
      ...current.slice(0, 3),
    ]);
    select(0);
    wait("");
  }
  async function render() {
    if (invalid) return;
    api.pause();
    player.current?.pause();
    say("");
    wait(cloud ? "Rendering your track…" : "Composing…");
    try {
      if (!cloud) {
        const w = new Worker(new URL("../../engine/music.worker.ts", import.meta.url));
        worker.current = w;
        w.onerror = (e) => {
          e.preventDefault();
          wait("");
          say("Could not compose. Please try again.");
          w.terminate();
        };
        w.onmessage = ({ data }) => {
          keep(data.score, scores[style].name);
          w.terminate();
        };
        w.postMessage({ style, bpm, seconds, drop, seed: crypto.getRandomValues(new Uint32Array(1))[0] });
        return;
      }
      const signal = controller.current!.signal;
      const res = await fetch("/api/music", {
        method: "POST",
        signal,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          prompt:
            prompt.trim() +
            (drop ? " Build tension and land the beat at " + drop.toFixed(2) + " seconds." : ""),
          lyrics: words,
          bpm,
          seconds,
        }),
      });
      const result = await res.json();
      if (!res.ok) throw Error(result.error || "Could not render.");
      if (sample) { available(false); host(false); }
      const audio = await fetch(result.url, { signal });
      if (!audio.ok) throw Error("Could not load the generated audio.");
      const context = new OfflineAudioContext(2, 1, rate);
      const buffer = await context.decodeAudioData(await audio.arrayBuffer());
      const left = new Float32Array(buffer.getChannelData(0)),
        right = new Float32Array(buffer.getChannelData(buffer.numberOfChannels > 1 ? 1 : 0));
      keep({ left, right, beats: detectBeats(left, rate) }, "ACE Step");
    } catch (e) {
      say((e as Error).message);
      wait("");
    }
  }
  return (
    <section className="composer">
      <h2>Make music</h2>
      {ready && !sample && (
        <details>
          <summary>Listen to the ACE Step test</summary>
          <p>12 seconds · 96 BPM · Moody electronic beat with electric piano and sub bass</p>
          <audio
            controls
            preload="none"
            src="/api/music"
            onPlay={() => {
              api.pause();
              player.current?.pause();
            }}
          />
          <a href="/api/music" download="Studio-ACE.wav">
            Download test WAV
          </a>
        </details>
      )}
      <fieldset disabled={!!pending}>
        {ready && (
          <label>
            Sound engine
            <select value={cloud ? "ace" : "local"} onChange={(e) => host(e.target.value === "ace")}>
              <option value="ace">ACE Step 1.5 · {sample ? "Free sample" : "Owner pilot"}</option>
              <option value="local">Timing sketch · Free</option>
            </select>
          </label>
        )}
        <label>
          {cloud ? "Style and production" : "Sketch a beat"}
          <textarea
            rows={cloud ? 7 : 3}
            maxLength={500}
            placeholder={
              cloud
                ? "Pick a style below or describe the instruments, groove, dynamics and ending."
                : "Dark trap beat, 140 BPM"
            }
            value={prompt}
            onChange={(e) => describe(e.target.value)}
          />
        </label>
        <p>
          {cloud
            ? sample ? "One free ACE Step track up to 15 seconds. Only your prompt and lyrics are sent for rendering." : "Your prompt and lyrics are sent for rendering. Footage stays here. Owner render limits apply."
            : "Free timing sketch with basic browser sounds. Import a finished song for your final mix."}
        </p>
        <button disabled={videoSpan < 0.5} onClick={scan}>
          Match my video <small>Find a tempo and accent the biggest visual change</small>
        </button>
        {analysis && <p role="status">{analysis}</p>}
        <details>
          <summary>Import from Rhyme Protocol</summary>
          <p>Choose a saved score or lyrics file. Importing does not start a render.</p>
          <input
            type="file"
            aria-label="Import score or lyrics"
            accept=".json,.txt"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              try {
                if (f.size > 65536) throw Error("Choose a score under 64 KB.");
                const text = await f.text();
                const project = f.name.toLowerCase().endsWith(".txt")
                  ? { lyrics: text.slice(0, 1500), vocal: true, prompt, seconds, limited: text.length > 1500 }
                  : readRhyme(text);
                describe(project.prompt);
                if (tagsOnly(project.lyrics)) {
                  setTags(project.lyrics);
                  setMode("tags");
                } else {
                  verse(project.lyrics);
                  setMode(project.vocal ? "vocal" : "instrumental");
                  setTags(null);
                }
                setSeconds(project.seconds);
                cue(0);
                say(
                  project.limited
                    ? "Imported up to 60 seconds, 500 prompt characters and 1500 lyric characters. Review before rendering."
                    : "",
                );
              } catch {
                say("Choose a Rhyme Protocol score JSON or a plain text lyric file.");
              }
            }}
          />
        </details>
        {!cloud && (lyrics || customTags) && <p>The timing sketch ignores lyrics and section tags.</p>}
        {tagged && <p>Choose a starting arrangement. Each preset replaces the style, tempo and tags.</p>}
        <div className="scoreChoices">
          {scores.map((s, i) => (
            <button
              key={s.name}
              aria-pressed={tagged ? prompt === soundtracks[i].style : style === i}
              onClick={() => {
                if (tagged) {
                  choosePreset(i);
                  setTags(null);
                  tempo(soundtracks[i].bpm);
                  write(soundtracks[i].style);
                  return;
                }
                pick(i);
                tempo(s.bpm);
                write(s.feel);
              }}
            >
              {tagged ? soundtracks[i].name : s.name}
            </button>
          ))}
        </div>
        {cloud && (
          <label>
            Arrangement
            <select value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
              <option value="tags">Section tags only · No sung lines</option>
              <option value="instrumental">Force instrumental</option>
              <option value="vocal">Sing my lyrics</option>
            </select>
          </label>
        )}
        {tagged && (
          <>
            <label>
              Section tags
              <textarea rows={5} maxLength={1500} value={tags} onChange={(e) => setTags(e.target.value)} />
            </label>
            <p>Use one bracketed cue per line. Leave out lyrics. ACE may still produce voice sounds.</p>
            {!tagsOnly(tags) && (
              <p role="alert">Use cues like [Build] or [Drop]. Remove unbracketed text and [Instrumental].</p>
            )}
            {customTags !== null && <button onClick={() => setTags(null)}>Reset tags for this length</button>}
          </>
        )}
        {cloud && mode === "vocal" && (
          <label>
            Original lyrics
            <textarea
              rows={5}
              maxLength={1500}
              value={lyrics}
              onChange={(e) => verse(e.target.value)}
              placeholder="Paste your verse from Rhyme Protocol"
            />
          </label>
        )}
        <label>
          Tempo · {bpm} BPM
          <input type="range" min={60} max={170} value={bpm} onChange={(e) => tempo(+e.target.value)} />
        </label>
        <label>
          Length · {seconds.toFixed(2)}s
          <input
            type="range"
            min={0.25}
            max={60}
            step={0.25}
            value={seconds}
            onChange={(e) => {
              setSeconds(+e.target.value);
              cue(0);
            }}
          />
        </label>
        <label>
          Beat accent · {drop ? drop.toFixed(2) + "s" : "Off"}
          <input
            type="range"
            min={0}
            max={Math.max(0, seconds - 0.1)}
            step={0.05}
            value={drop}
            onChange={(e) => cue(+e.target.value)}
          />
        </label>
        <button
          onClick={() => {
            setSeconds(Math.min(duration, 60));
            cue(0);
          }}
        >
          Match {target ? "audio clip" : "video"} · {Math.min(duration, 60).toFixed(2)}s
        </button>
        {cloud && sample && seconds > 15 && <p>Shorten your sample to 15 seconds.</p>}
        {cloud && seconds < 2 && <p>ACE Step needs at least 2 seconds.</p>}
        <button className="btn btn-cyan" disabled={invalid} onClick={render}>
          {pending ||
            (cloud ? "Generate with ACE Step" : track ? "Make another version" : "Preview timing for free")}
        </button>
      </fieldset>
      {error && <p role="alert">{error}</p>}
      {track && (
        <>
          <label>
            Compare takes · Last four until you leave
            <select value={index} onChange={(e) => select(+e.target.value)}>
              {takes.map((t, i) => (
                <option value={i} key={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          <audio ref={player} controls src={track.url} onPlay={api.pause} />
          <a href={track.url} download={track.name}>
            Download WAV
          </a>
          <button
            className="btn btn-cyan"
            disabled={!!pending || !!api.busy}
            onClick={() => {
              player.current?.pause();
              api.addScore(track.score, track.name, target?.id);
              done();
            }}
          >
            {target
              ? "Replace audio clip"
              : api.audioClips.length
                ? "Append after current audio"
                : "Add to timeline"}
          </button>
          {target && (
            <p>Replaces {api.assetFor(target.assetId)?.name}. Changing length shifts later audio.</p>
          )}
        </>
      )}
    </section>
  );
}
