"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Lock, RefreshCw, Unlock, Upload } from "lucide-react";
import { detectBeats } from "@/lib/beats";
import { energyCurve, estimateBpm } from "@/lib/beat-grid";
import type { SongAnalysis } from "@/lib/song-decode";
import { INLINE_AUDIO_LIMIT, SUNO_LOCKED_MESSAGE, storeSongAudio } from "@/lib/song-upload";
import type { SongJob, SongPipeline, SongShot, SongWorkerStatus } from "@/lib/song-video";
import "./song.css";

type Phase = "intake" | "board" | "render";

async function readError(response: Response) {
  const data = await response.json().catch(() => ({ error: "Request failed." }));
  if (!response.ok) throw new Error(data.error || "Request failed.");
  return data as SongJob;
}

export function SongVideo({ watermark, active = true }: { watermark: boolean; active?: boolean }) {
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
  const [previewUrl, setPreviewUrl] = useState("");
  const audioRef = useRef<HTMLAudioElement>(null);
  const [previewShot, setPreviewShot] = useState(0);

  const selected = useMemo(() => job?.grid.shots ?? [], [job]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  async function analyzeBlob(blob: Blob): Promise<SongAnalysis> {
    const context = new AudioContext();
    try {
      const decoded = await context.decodeAudioData(await blob.arrayBuffer());
      const sampleRate = 22050;
      const length = Math.max(1, Math.ceil(decoded.duration * sampleRate));
      const samples = new Float32Array(length);
      for (let index = 0; index < length; index += 1) {
        const source = Math.min(decoded.length - 1, Math.floor((index * decoded.sampleRate) / sampleRate));
        let sum = 0;
        for (let channel = 0; channel < decoded.numberOfChannels; channel += 1) {
          sum += decoded.getChannelData(channel)[source] ?? 0;
        }
        samples[index] = sum / decoded.numberOfChannels;
      }
      const beats = detectBeats(samples, sampleRate);
      return {
        durationSec: Math.round(decoded.duration * 1000) / 1000,
        sampleRate,
        beats,
        energy: energyCurve(samples, sampleRate),
        bpm: estimateBpm(beats),
      };
    } finally {
      await context.close();
    }
  }

  async function plan(nextDemo = demo) {
    setError("");
    setBusy("Reading the song and locking the beat grid…");
    try {
      let next: SongJob;
      if (nextDemo || (!file && !sunoUrl.trim())) {
        next = await readError(
          await fetch("/api/song", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              demo: true,
              action: "plan",
              pipeline,
              parallelism,
              creditCapUsd: cap,
              style,
              characterNote: characterNote || characterFile?.name || "",
            }),
          }),
        );
        setPreviewUrl("");
      } else {
        let blob: Blob;
        let source: "upload" | "suno" = "upload";
        let label = file?.name || "upload";
        let stored: { audioName: string; audioWorkspace?: string; audioJobId?: string } | null = null;
        if (file) {
          blob = file;
          stored = await storeSongAudio(file, file.name);
        } else {
          source = "suno";
          const imported = await fetch("/api/song/suno", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ sunoUrl: sunoUrl.trim() }),
          });
          const payload = await imported.json().catch(() => ({}));
          if (!imported.ok) throw new Error(payload.error || SUNO_LOCKED_MESSAGE);
          label = payload.label || "suno";
          if (typeof payload.read === "string") {
            blob = await (await fetch(payload.read)).blob();
          } else if (typeof payload.audioBase64 === "string") {
            const binary = Uint8Array.from(atob(payload.audioBase64), (char) => char.charCodeAt(0));
            blob = new Blob([binary], { type: "audio/mpeg" });
          } else {
            throw new Error("Suno import did not return audio.");
          }
          stored = { audioName: payload.audioName, audioJobId: payload.jobId };
        }
        const analysis = await analyzeBlob(blob);
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        setPreviewUrl(URL.createObjectURL(blob));
        let audioBase64: string | undefined;
        if (!stored) {
          if (blob.size > INLINE_AUDIO_LIMIT) {
            throw new Error("Songs over 3 MB need studio storage before they can be planned.");
          }
          const bytes = new Uint8Array(await blob.arrayBuffer());
          let binary = "";
          for (let index = 0; index < bytes.length; index += 1) binary += String.fromCharCode(bytes[index]!);
          audioBase64 = btoa(binary);
        }
        next = await readError(
          await fetch("/api/song", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              analysis,
              source,
              label,
              audioName: stored?.audioName,
              audioJobId: stored?.audioJobId,
              audioBase64,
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
    <div className={active ? "songbay" : undefined} hidden={!active}>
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
                placeholder="Suno song or audio URL"
              />
              <small className="sunohint">
                Suno now locks direct audio downloads on most tracks. If a URL fails, download the MP3/WAV from Suno and drop it into the uploader above.
              </small>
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

          {job.estimate.blockers.length > 0 && (
            <div className="songwarn" role="status">
              <strong>Plan warnings</strong>
              {job.estimate.blockers.map((blocker) => (
                <p key={blocker.code}>{blocker.message}</p>
              ))}
            </div>
          )}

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
                  <span>{workerStatusLabel(worker.status)}</span>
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
            <div className="exports" id="song-export">
              {job.exports.map((item) => (
                <figure key={item.aspect}>
                  <video src={item.url} controls playsInline />
                  <figcaption>{item.aspect} export</figcaption>
                </figure>
              ))}
            </div>
          )}

          {job.preview?.mode === "storyboard" && (
            <div className="songpreview" id="song-preview">
              <h2>Storyboard preview</h2>
              {job.grid.shots[previewShot]?.keyframe ? <img src={job.grid.shots[previewShot].keyframe} alt="" /> : null}
              <p>
                {job.grid.shots[previewShot]?.id} · {job.grid.shots[previewShot]?.section} ·{" "}
                {job.grid.shots[previewShot]?.duration.toFixed(2)}s
              </p>
              {previewUrl ? (
                <audio
                  ref={audioRef}
                  src={previewUrl}
                  controls
                  onTimeUpdate={(event) => {
                    const time = event.currentTarget.currentTime;
                    const index = job.grid.shots.findIndex((shot) => time >= shot.start && time < shot.end);
                    if (index >= 0) setPreviewShot(index);
                  }}
                />
              ) : (
                <p>Demo dry-run keeps the click track on the server. Upload a song to hear it against the storyboard.</p>
              )}
            </div>
          )}
        </section>
      )}

      {busy && <p role="status">{busy}</p>}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

function workerStatusLabel(status: SongWorkerStatus["status"]) {
  return status === "deleted" ? "cleaned up" : status;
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
