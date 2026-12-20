"use client";
import { useEffect, useRef, useState } from "react";
import { accent, analyzeVideo, direction } from "@/engine/direction";
import { rate, scores, scoreWave, type compose } from "@/engine/score";
import { readRhyme } from "@/lib/music-request";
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
    [vocal, sing] = useState(false);
  const [style, pick] = useState(0),
    [bpm, tempo] = useState<number>(112),
    [drop, cue] = useState(0);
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
  useEffect(() => {
    const abort = new AbortController();
    controller.current = abort;
    const check = () =>
      fetch("/api/session", { signal: abort.signal, cache: "no-store" })
        .then((r) => r.json())
        .then((s) => {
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
    api.pause();
    player.current?.pause();
    say("");
    wait(cloud ? "Rendering on Daytona…" : "Composing…");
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
          lyrics: vocal ? lyrics : "",
          bpm,
          seconds,
        }),
      });
      const result = await res.json();
      if (!res.ok) throw Error(result.error || "Could not render.");
      const audio = await fetch(result.url, { signal });
      if (!audio.ok) throw Error("Could not load the generated audio.");
      const context = new OfflineAudioContext(2, 1, rate);
      const buffer = await context.decodeAudioData(await audio.arrayBuffer());
      const left = new Float32Array(buffer.getChannelData(0)),
        right = new Float32Array(buffer.getChannelData(buffer.numberOfChannels > 1 ? 1 : 0));
      keep(accent({ left, right, beats: detectBeats(left, rate) }, drop), "ACE Step");
    } catch (e) {
      say((e as Error).message);
      wait("");
    }
  }
  return (
    <section className="composer">
      <h2>Make music</h2>
      {ready && (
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
              <option value="ace">ACE Step 1.5 · Owner pilot</option>
              <option value="local">Browser instruments · Free</option>
            </select>
          </label>
        )}
        <label>
          Describe your soundtrack
          <textarea
            rows={3}
            maxLength={500}
            placeholder="Dark trap beat, heavy bass, 140 BPM"
            value={prompt}
            onChange={(e) => describe(e.target.value)}
          />
        </label>
        <p>
          {cloud
            ? "Your prompt and lyrics go to a private GPU. Footage stays here. Owner render limits apply."
            : "Free browser instruments match style and tempo keywords. No AI or credits. Try trap, cinematic, lo fi or synth pop."}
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
                verse(project.lyrics);
                sing(project.vocal);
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
        {!cloud && lyrics && <p>Lyrics imported. The free browser engine plays instrumentals only.</p>}
        <div className="scoreChoices">
          {scores.map((s, i) => (
            <button
              key={s.name}
              aria-pressed={style === i}
              onClick={() => {
                pick(i);
                tempo(s.bpm);
                write(s.feel);
              }}
            >
              {s.name}
            </button>
          ))}
        </div>
        {cloud && (
          <label>
            Voice
            <select
              value={vocal ? "vocal" : "instrumental"}
              onChange={(e) => sing(e.target.value === "vocal")}
            >
              <option value="instrumental">Instrumental</option>
              <option value="vocal">Sing my lyrics</option>
            </select>
          </label>
        )}
        {cloud && vocal && (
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
        {cloud && seconds < 2 && <p>ACE Step needs at least 2 seconds.</p>}
        <button
          className="btn btn-cyan"
          disabled={cloud && (!prompt.trim() || seconds < 2 || (vocal && !lyrics.trim()))}
          onClick={render}
        >
          {pending ||
            (cloud ? "Generate with ACE Step" : track ? "Make another version" : "Compose free instrumental")}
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
