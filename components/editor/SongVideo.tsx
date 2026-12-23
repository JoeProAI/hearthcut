"use client";

import { useMemo, useRef, useState } from "react";
import { Lock, RefreshCw, Unlock, Upload } from "lucide-react";
import type { SongJob, SongPipeline, SongShot } from "@/lib/song-video";
import "./song.css";

type Phase = "intake" | "board" | "render";

async function readError(response: Response) {
  const data = await response.json().catch(() => ({ error: "Request failed." }));
  if (!response.ok) throw new Error(data.error || "Request failed.");
  return data as SongJob;
}

export function SongVideo({ watermark }: { watermark: boolean }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [phase, setPhase] = useState<Phase>("intake");
  const [file, setFile] = useState<File | null>(null);
  const [sunoUrl, setSunoUrl] = useState("");
  const [style, setStyle] = useState("Night highway, sodium lamps, locked leather jacket, 35mm");
  const [characterNote, setCharacterNote] = useState("");
  const [characterFile, setCharacterFile] = useState<File | null>(null);
  const [pipeline, setPipeline] = useState<SongPipeline>("fast");
  const [parallelism, setParallelism] = useState(4);
  const [cap, setCap] = useState(6);
  const [job, setJob] = useState<SongJob | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [demo, setDemo] = useState(true);

  const selected = useMemo(() => job?.grid.shots ?? [], [job]);

  async function plan(nextDemo = demo) {
    setError("");
    setBusy("Reading the song and locking the beat grid…");
    try {
      let next: SongJob;
      if (file && !nextDemo) {
        const form = new FormData();
        form.set("audio", file);
        form.set("action", "plan");
        form.set("pipeline", pipeline);
        form.set("parallelism", String(parallelism));
        form.set("creditCapUsd", String(cap));
        form.set("style", style);
        form.set("characterNote", characterNote || characterFile?.name || "");
        next = await readError(await fetch("/api/song", { method: "POST", body: form }));
      } else {
        next = await readError(
          await fetch("/api/song", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              demo: nextDemo || (!file && !sunoUrl.trim()),
              sunoUrl: nextDemo ? undefined : sunoUrl.trim() || undefined,
              action: "plan",
              pipeline,
              parallelism,
              creditCapUsd: cap,
              style,
              characterNote: characterNote || characterFile?.name || "",
            }),
          }),
        );
      }
      setJob(next);
      setPhase("board");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not analyze that song.");
    } finally {
      setBusy("");
    }
  }

  async function patch(shotId: string, body: object) {
    if (!job) return;
    setError("");
    try {
      const next = await readError(
        await fetch(`/api/song/${job.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ shotId, ...body }),
        }),
      );
      setJob(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update that shot.");
    }
  }

  async function render(mode: "dry-run" | "live") {
    setError("");
    setBusy(mode === "dry-run" ? "Dry-run: sharding mock takes across the GPU plan…" : "Launching spot workers…");
    setPhase("render");
    try {
      if (!job) throw new Error("Analyze the song before rendering.");
      const next = await readError(
        await fetch(`/api/song/${job.id}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: mode }),
        }),
      );
      setJob(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Render failed.");
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="songbay">
      <header className="songhead">
        <div>
          <p className="kicker">SONG TO VIDEO</p>
          <h1>Beat-locked picture for a finished track</h1>
          <p>Upload a song or paste a Suno URL. Lock the cast, pick a pipeline, then dry-run the multi-GPU plan at $0.</p>
        </div>
        <div className="songmeta">
          <span>{watermark ? "Watermark on free GPU results" : "No watermark for testers"}</span>
          <span>16:9 master + 9:16 cut</span>
        </div>
      </header>

      {phase === "intake" && (
        <section className="songintake">
          <div className="songcard">
            <h2>Intake</h2>
            <label className="drop">
              <Upload size={18} />
              <strong>{file ? file.name : "Drop MP3, WAV or M4A"}</strong>
              <input
                ref={fileRef}
                type="file"
                accept=".mp3,.wav,.m4a,audio/mpeg,audio/wav,audio/mp4"
                onChange={(event) => {
                  setFile(event.target.files?.[0] ?? null);
                  setDemo(false);
                }}
              />
            </label>
            <label>
              Suno URL
              <input
                value={sunoUrl}
                onChange={(event) => {
                  setSunoUrl(event.target.value);
                  setDemo(false);
                }}
                placeholder="https://suno.com/song/…"
              />
            </label>
            <label>
              Visual style / story
              <textarea value={style} maxLength={500} rows={3} onChange={(event) => setStyle(event.target.value)} />
            </label>
            <label>
              Character reference
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(event) => setCharacterFile(event.target.files?.[0] ?? null)}
              />
            </label>
            <label>
              Cast note
              <input
                value={characterNote}
                maxLength={240}
                onChange={(event) => setCharacterNote(event.target.value)}
                placeholder="Same lead, red coat, no wardrobe change"
              />
            </label>
            <div className="aspects">
              <span>16:9 master</span>
              <span>9:16 vertical cut</span>
            </div>
            <button className="ghost" onClick={() => { setDemo(true); setFile(null); setSunoUrl(""); }}>
              Use the studio demo track
            </button>
          </div>

          <div className="songcard">
            <h2>Pipeline and cap</h2>
            <button className={pipeline === "fast" ? "pick on" : "pick"} onClick={() => { setPipeline("fast"); setCap(6); }}>
              <strong>Fast LTX-2.5 Multi-Take</strong>
              <small>Spot RTX PRO 6000 pool · 3 takes/shot · about 3.5–5.2¢/clip · est. $4–6/song</small>
            </button>
            <button className={pipeline === "hybrid" ? "pick on" : "pick"} onClick={() => { setPipeline("hybrid"); setCap(18); }}>
              <strong>Hybrid Max-Quality</strong>
              <small>LTX-2.5 motion + Wan 2.2 hero shots · SeedVR2 · RIFE · film LUT · est. $12–18/song</small>
            </button>
            <label>
              GPU parallelism · {parallelism} Spot RTX PRO 6000{parallelism === 1 ? "" : "s"}
              <input type="range" min={1} max={8} value={parallelism} onChange={(event) => setParallelism(Number(event.target.value))} />
            </label>
            <label>
              Hard per-job credit cap (USD)
              <input type="number" min={0.5} max={25} step={0.5} value={cap} onChange={(event) => setCap(Number(event.target.value))} />
            </label>
            <button className="btn-cyan" disabled={!!busy} onClick={() => void plan()}>
              Analyze beats and build storyboard
            </button>
          </div>
        </section>
      )}

      {job && phase !== "intake" && (
        <section className="songboard">
          <div className="songstats">
            <div><small>BPM</small><strong>{job.grid.bpm}</strong></div>
            <div><small>Duration</small><strong>{job.grid.durationSec.toFixed(1)}s</strong></div>
            <div><small>Shots</small><strong>{job.grid.shots.length}</strong></div>
            <div><small>Estimate</small><strong>${job.estimate.costUsd.toFixed(2)}</strong></div>
            <div><small>Cap</small><strong>${job.creditCapUsd.toFixed(2)}</strong></div>
          </div>

          <div className="beatgrid" aria-label="Beat grid">
            {job.grid.sections.map((section) => (
              <div key={section.kind} className={`section ${section.kind}`} style={{ flex: Math.max(0.4, section.end - section.start) }}>
                {section.kind}
              </div>
            ))}
          </div>
          <div className="markers" aria-hidden="true">
            {job.grid.beats.slice(0, 96).map((beat) => (
              <i key={beat} style={{ left: `${(beat / job.grid.durationSec) * 100}%` }} />
            ))}
          </div>

          <div className="shots">
            {selected.map((shot) => (
              <ShotCard key={shot.id} shot={shot} onLock={patch} />
            ))}
          </div>

          <div className="workers">
            <h2>GPU workers</h2>
            <div className="workerrow">
              {(job.workers.length ? job.workers : Array.from({ length: parallelism }, (_, index) => ({ id: `plan-${index}`, index, shotIds: [], status: "queued" as const, takesDone: 0, takesTotal: 0 }))).map((worker) => (
                <article key={worker.id}>
                  <strong>GPU {worker.index + 1}</strong>
                  <span>{worker.status}</span>
                  <small>{worker.shotIds.length} shots · {worker.takesDone}/{worker.takesTotal || worker.shotIds.length * 3} takes</small>
                </article>
              ))}
            </div>
          </div>

          <div className="songactions">
            <button className="ghost" onClick={() => setPhase("intake")}>Back to intake</button>
            <button className="btn-cyan" disabled={!!busy} onClick={() => void render("dry-run")}>
              Dry-run multi-GPU plan · $0
            </button>
            <button className="ghost" disabled={!!busy} onClick={() => void render("live")}>
              Live spot render
            </button>
          </div>

          {job.exports.length > 0 && (
            <div className="exports">
              {job.exports.map((item) => (
                <figure key={item.aspect}>
                  <video src={item.url} controls playsInline />
                  <figcaption>{item.aspect} export</figcaption>
                </figure>
              ))}
            </div>
          )}
        </section>
      )}

      {busy && <p role="status">{busy}</p>}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

function ShotCard({
  shot,
  onLock,
}: {
  shot: SongShot;
  onLock: (shotId: string, body: object) => Promise<void>;
}) {
  return (
    <article className={shot.locked ? "shot locked" : "shot"}>
      {shot.keyframe ? <img src={shot.keyframe} alt="" /> : <div className="ph" />}
      <div>
        <strong>{shot.id}</strong>
        <small>
          {shot.section} · {shot.cut === "beat" ? "1-beat cut" : "hold"} · {shot.duration.toFixed(2)}s
          {shot.hero ? " · hero" : ""}
        </small>
        <p>{shot.qc.note}</p>
        <div className="takes">
          {shot.takes.map((take) => (
            <button
              key={take.id}
              aria-pressed={take.selected}
              onClick={() => void onLock(shot.id, { take: take.index })}
            >
              Take {take.index + 1}
            </button>
          ))}
        </div>
        <div className="shotbtns">
          <button onClick={() => void onLock(shot.id, { locked: !shot.locked })}>
            {shot.locked ? <Lock size={14} /> : <Unlock size={14} />}
            {shot.locked ? "Locked" : "Lock"}
          </button>
          <button disabled={shot.locked} onClick={() => void onLock(shot.id, { regenerate: true })}>
            <RefreshCw size={14} />
            Regenerate
          </button>
        </div>
      </div>
    </article>
  );
}
