"use client";

import { formatTimecode } from "@/lib/format";
import type { AspectId } from "@/lib/types";

const ASPECTS: AspectId[] = ["1:1", "9:16", "16:9"];
import { ChevronLeft, ChevronRight, Pause, Play, Scissors, Trash2 } from "lucide-react";
import { CreditsDrawer } from "./CreditsDrawer";
import { Inspector } from "./Inspector";
import { Mark } from "./Mark";
import { MediaBin } from "./MediaBin";
import { Monitor } from "./Monitor";
import { NodeRail } from "./NodeRail";
import { Timeline } from "./Timeline";
import { useEditor } from "./use-editor";

export function Editor() {
  const api = useEditor();
  const liveBlocked = !api.estimate.launchAllowed || !api.daytonaConfigured;
  const liveTitle = !api.daytonaConfigured
    ? "Set DAYTONA_API_KEY to launch a spot sandbox"
    : (api.estimate.blockers[0]?.message ?? "Launch a spot GPU sandbox");
  return (
    <div className="bay-root">
      <header className="mast">
        <div className="brand">
          <Mark />
          <div className="brand-copy">
            <span className="brand-kicker">SPOT GPU EDIT BAY</span>
            <h1 className="brand-name">HearthCut</h1>
          </div>
        </div>
        <label className="project-field">
          <span>REEL</span>
          <input value={api.projectName} onChange={(event) => api.setProjectName(event.target.value)} maxLength={48} />
        </label>
        <div className="seg" role="radiogroup" aria-label="Aspect ratio">
          {ASPECTS.map((aspect) => (
            <button
              key={aspect}
              type="button"
              role="radio"
              aria-checked={api.aspect === aspect}
              className={`seg-btn ${api.aspect === aspect ? "is-on" : ""}`}
              onClick={() => api.setAspect(aspect as AspectId)}
            >
              {aspect}
            </button>
          ))}
        </div>
        <div className="seg" role="radiogroup" aria-label="Frame rate">
          {([30, 60] as const).map((fps) => (
            <button
              key={fps}
              type="button"
              role="radio"
              aria-checked={api.fps === fps}
              className={`seg-btn ${api.fps === fps ? "is-on" : ""}`}
              onClick={() => api.setFps(fps)}
            >
              {fps}
            </button>
          ))}
        </div>
        <div className="mast-actions">
          <button type="button" className="btn btn-ghost" onClick={() => void api.exportWebm()} disabled={api.videoClips.length === 0 || api.busy !== null}>
            {api.busy === "export" ? `EXPORT ${Math.round(api.exportProgress * 100)}%` : "EXPORT WEBM"}
          </button>
          <button type="button" className="btn btn-cyan" data-testid="dry-run" onClick={() => void api.runJob("dry-run")} disabled={api.videoClips.length === 0 || api.busy !== null}>
            {api.busy === "job" ? "PRICING" : "DRY RUN $0"}
          </button>
          <button type="button" className={`btn btn-rec ${api.busy === "job" ? "is-busy" : ""}`} data-testid="render" title={liveTitle} onClick={() => void api.runJob("live")} disabled={api.videoClips.length === 0 || api.busy !== null || liveBlocked}>
            {api.busy === "job" ? "ON SPOT" : "RENDER"}
          </button>
        </div>
      </header>

      <div className="deck-grid">
        <MediaBin api={api} />
        <div className="stage-column">
          <Monitor api={api} />
          <div className="transport" aria-label="Transport">
            <button type="button" className="btn btn-key" aria-label="Shuttle reverse" onClick={() => api.shuttle(-1)}>
              <ChevronLeft size={16} strokeWidth={1.75} />J
            </button>
            <button type="button" className="btn btn-key" aria-label="Pause" onClick={() => api.shuttle(0)}>
              K
            </button>
            <button type="button" className="btn btn-key" aria-label="Shuttle forward" onClick={() => api.shuttle(1)}>
              L
              <ChevronRight size={16} strokeWidth={1.75} />
            </button>
            <button type="button" className="btn btn-rec transport-play" data-testid="play" onClick={api.togglePlay} disabled={api.videoClips.length === 0 && api.audioClips.length === 0}>
              {api.playing ? <Pause size={16} strokeWidth={1.75} /> : <Play size={16} strokeWidth={1.75} />}
              {api.playing ? "PAUSE" : "PLAY"}
            </button>
            <button type="button" className="btn btn-ghost" onClick={api.splitAtPlayhead} disabled={api.selection?.track !== "video"}>
              <Scissors size={16} strokeWidth={1.75} />
              SPLIT
            </button>
            <button type="button" className="btn btn-ghost" onClick={api.deleteSelected} disabled={!api.selection}>
              <Trash2 size={16} strokeWidth={1.75} />
              LIFT
            </button>
            <button type="button" className="credits-pill" onClick={() => api.setCreditsOpen(!api.creditsOpen)} data-testid="credits-pill">
              <span>CREW {api.creditView?.freeStarterJobs ?? 3}</span>
              <span>{api.creditView?.credits ?? 0} CR</span>
            </button>
            <span className="transport-code">{formatTimecode(api.time)}</span>
            <span className="transport-rate">{api.rate < 0 ? `REVERSE ${Math.abs(api.rate)}X` : api.rate === 1 ? "1X" : `${api.rate}X`}</span>
          </div>
        </div>
        <Inspector api={api} />
      </div>

      <section className="timeline-dock" aria-label="Magnetic timeline">
        <Timeline api={api} />
        <NodeRail api={api} />
        <p className="status-line" role="status" aria-live="polite">
          {api.status}
        </p>
      </section>
      <CreditsDrawer api={api} />
      <div ref={api.sinkRef} className="media-sink" />
    </div>
  );
}
