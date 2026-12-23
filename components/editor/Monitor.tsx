"use client";

import { TRANSITIONS, transitionAt } from "@/lib/timeline";
import { Compare } from "./Compare";
import { Scan, Columns2 } from "lucide-react";
import type { EditorController } from "./use-editor";

export function Monitor({ api }: { api: EditorController }) {
  const mix = transitionAt(api.videoClips, api.time);
  const empty = api.videoClips.length === 0;
  const span = Math.max(api.programDuration, 1);
  return (
    <section className="crt" aria-label="Preview monitor">
      <div className="crt-bar">
        <span className={`lamp ${api.playing ? "is-live" : ""}`} />

        {mix && <span className="monitorTransition">{TRANSITIONS[mix.incoming.transitionIn]}</span>}
        <button className="mini" aria-pressed={api.guides} onClick={() => api.setGuides(!api.guides)}>
          <Scan size={15} /> Guides
        </button>
        {api.comparison ? (
          <>
            <button className="mini" aria-pressed={api.rate === 0.5} onClick={api.slow}>
              ½ speed
            </button>
            <button className="mini" onClick={api.acceptTake}>
              Keep result
            </button>
            <button className="mini" onClick={api.restore}>
              Restore original
            </button>
          </>
        ) : api.selection?.track === "video" && api.assetFor(api.selection.clip.assetId)?.url ? (
          <label className="mini">
            <Columns2 size={15} /> Compare 3×
            <input
              type="file"
              hidden
              accept="video/*"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file && api.selection)
                  void api.addFiles([file], { target: api.selection.clip, insert: false, compare: true });
              }}
            />
          </label>
        ) : null}
      </div>
      <div className={`crt-glass aspect-${api.aspect.replace(":", "")}`}>
        <canvas onClick={api.togglePlay} ref={api.canvasRef} data-testid="monitor-canvas" />
        {api.comparison && <Compare api={api} />}
        {empty ? (
          <div className="empty-monitor">
            <p className="brand-kicker">DOLLARGIF STUDIO / SCREEN 01</p>
            <strong>Cut the scene.</strong>
            <p>Import a clip or try the demo reel.</p>
            <button className="btn btn-cyan" onClick={() => api.fileRef.current?.click()}>
              Import footage
            </button>
            <button type="button" className="mini" onClick={() => void api.loadDemo()} disabled={api.busy !== null}>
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
          <i
            key={beat.toFixed(3)}
            className={Math.abs(beat - api.time) < 0.09 ? "is-hot" : ""}
            style={{ left: `${(beat / span) * 100}%` }}
          />
        ))}
      </div>
    </section>
  );
}
