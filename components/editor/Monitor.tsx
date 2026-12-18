"use client";

import { formatTimecode } from "@/lib/format";
import type { EditorController } from "./use-editor";

export function Monitor({ api }: { api: EditorController }) {
  const empty = api.videoClips.length === 0;
  const span = Math.max(api.programDuration, 1);
  return (
    <section className="crt" aria-label="Preview monitor">
      <div className="crt-bar">
        <span className={`lamp ${api.playing ? "is-live" : ""}`} />
        <span>PREVIEW DECK</span>
        <strong className="timecode" data-testid="timecode">
          {formatTimecode(api.time)}
        </strong>
        <span className="crt-meta">
          {api.aspect} · {api.fps} FPS
        </span>
      </div>
      <div className={`crt-glass aspect-${api.aspect.replace(":", "")}`}>
        <canvas ref={api.canvasRef} data-testid="monitor-canvas" />
        {empty ? (
          <div className="empty-monitor">
            <p className="brand-kicker">BAY IS DARK</p>
            <p>Load the demo reel or drop a picture onto the bin.</p>
            <button type="button" className="btn btn-rec" onClick={() => void api.loadDemo()} disabled={api.busy !== null}>
              {api.busy === "demo" ? "CUTTING DEMO REEL" : "LOAD DEMO SEQUENCE"}
            </button>
          </div>
        ) : null}
        <div className="vu" aria-hidden="true">
          {Array.from({ length: 12 }, (_, index) => {
            const threshold = (12 - index) / 12;
            const hot = api.meter >= threshold * 0.85;
            return <span key={threshold} className={hot ? "is-hot" : ""} data-zone={index > 8 ? "peak" : "ok"} />;
          })}
        </div>
      </div>
      <div className="beat-row" data-testid="beat-row" aria-hidden="true">
        {api.timelineBeats.slice(0, 64).map((beat) => (
          <i key={beat.toFixed(3)} className={Math.abs(beat - api.time) < 0.09 ? "is-hot" : ""} style={{ left: `${(beat / span) * 100}%` }} />
        ))}
      </div>
    </section>
  );
}
