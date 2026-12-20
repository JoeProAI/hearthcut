"use client";
import { useRef, useState, useEffect } from "react";
import { scores, type compose } from "@/engine/score";
import type { EditorController } from "./use-editor";
export function Music({ api, done }: { api: EditorController; done: () => void }) {
  const target =
    api.selection?.track === "audio"
      ? api.selection.clip
      : api.audioClips.length === 1
        ? api.audioClips[0]
        : undefined;
  const duration = target ? target.outPoint - target.inPoint : (api.videoClips.at(-1)?.end ?? 12);
  const [seconds, setSeconds] = useState(Math.min(duration, 60));
  const [style, pick] = useState(0),
    [bpm, tempo] = useState<number>(scores[0].bpm);
  const [track, setTrack] = useState<{ score: ReturnType<typeof compose>; url: string; name: string }>();
  const [pending, setPending] = useState(false),
    [error, say] = useState("");
  const worker = useRef<Worker | null>(null),
    player = useRef<HTMLAudioElement>(null);
  useEffect(() => () => worker.current?.terminate(), []);
  useEffect(
    () => () => {
      if (track) URL.revokeObjectURL(track.url);
    },
    [track],
  );
  function render() {
    api.pause();
    player.current?.pause();
    say("");
    setPending(true);
    try {
      const w = new Worker(new URL("../../engine/music.worker.ts", import.meta.url));
      worker.current = w;
      w.onerror = (e) => {
        e.preventDefault();
        setPending(false);
        say("Could not create this track. Try again.");
        w.terminate();
      };
      w.onmessage = ({ data }) => {
        const url = URL.createObjectURL(new Blob([data.bytes], { type: "audio/wav" }));
        setTrack({ url, score: data.score, name: scores[style].name + " " + bpm + " BPM.wav" });
        setPending(false);
        w.terminate();
      };
      w.postMessage({ style, bpm, seconds, seed: crypto.getRandomValues(new Uint32Array(1))[0] });
    } catch {
      setPending(false);
      say("Music creation needs a browser with worker support.");
    }
  }
  return (
    <section className="composer">
      <h2>Make music</h2>
      <p>
        Free instrumental music composed in your browser. Pick a sound, then listen before adding it. No key
        or credits.
      </p>
      <fieldset disabled={pending}>
        {scores.map((s, i) => (
          <button
            key={s.name}
            aria-pressed={style === i}
            onClick={() => {
              pick(i);
              tempo(s.bpm);
              setTrack(undefined);
            }}
          >
            <strong>{s.name}</strong>
            <small>{s.feel}</small>
          </button>
        ))}
        <label>
          Tempo · {bpm} BPM
          <input
            type="range"
            min={60}
            max={170}
            value={bpm}
            onChange={(e) => {
              tempo(+e.target.value);
              setTrack(undefined);
            }}
          />
        </label>
        <label>
          Length · {seconds.toFixed(2)} seconds
          <input
            type="range"
            min={0.25}
            max={60}
            step={0.25}
            value={seconds}
            onChange={(e) => {
              setSeconds(+e.target.value);
              setTrack(undefined);
            }}
          />
        </label>
        <button
          onClick={() => {
            setSeconds(Math.min(duration, 60));
            setTrack(undefined);
          }}
        >
          Match {target ? "audio clip" : "video"} · {Math.min(duration, 60).toFixed(2)}s{" "}
          {duration > 60 ? "(maximum)" : ""}
        </button>
        <button className="btn btn-cyan" onClick={render}>
          {pending ? "Composing…" : track ? "Make another version" : "Compose instrumental"}
        </button>
      </fieldset>
      {error && <p role="alert">{error}</p>}
      {track && (
        <>
          <audio ref={player} controls src={track.url} onPlay={api.pause} />
          <a href={track.url} download={track.name}>
            Download WAV
          </a>
          <button
            className="btn btn-cyan"
            disabled={pending || !!api.busy}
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
            <p>
              Replaces {api.assetFor(target.assetId)?.name}. Other clips stay in place on the video track.
              Later audio shifts if the length changes.
            </p>
          )}
        </>
      )}
    </section>
  );
}
