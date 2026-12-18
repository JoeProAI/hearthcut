"use client";

import { formatTimecode } from "@/lib/format";
import type { LaidClip } from "@/lib/timeline";
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { EditorController } from "./use-editor";

export function Timeline({ api }: { api: EditorController }) {
  const scroller = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(720);
  useEffect(() => {
    const node = scroller.current;
    if (!node) return;
    const observer = new ResizeObserver(() => setWidth(node.clientWidth));
    observer.observe(node);
    setWidth(node.clientWidth);
    return () => observer.disconnect();
  }, []);

  const duration = Math.max(api.programDuration, 0.001);
  const pps = Math.max(78, (Math.max(width, 320) - 12) / Math.max(duration, 8));
  const inner = Math.max(width, duration * pps + 28);

  function timeFromPointer(event: { clientX: number }) {
    const node = scroller.current;
    if (!node) return 0;
    const rect = node.getBoundingClientRect();
    const x = event.clientX - rect.left + node.scrollLeft;
    const raw = Math.min(duration, Math.max(0, x / pps));
    const beat = api.timelineBeats.find((marker) => Math.abs(marker - raw) < 0.08);
    return beat ?? raw;
  }

  return (
    <div className="timeline" data-testid="timeline">
      <div className="tl-gutters" aria-hidden="true">
        <span>TC</span>
        <span>V1</span>
        <span>A1</span>
      </div>
      <div
        className="tl-scroll"
        ref={scroller}
        onPointerDown={(event) => {
          if ((event.target as HTMLElement).closest(".clip, .trim")) return;
          api.seek(timeFromPointer(event), true);
        }}
      >
        <div className="tl-inner" style={{ width: inner }}>
          <div className="ruler" aria-hidden="true">
            {Array.from({ length: Math.ceil(duration) + 1 }, (_, second) => (
              <span key={second} className="ruler-mark" style={{ left: second * pps }}>
                {formatTimecode(second).slice(3, 8)}
              </span>
            ))}
            {api.timelineBeats.map((beat) => (
              <i key={`b${beat.toFixed(3)}`} className="beat-mark" style={{ left: beat * pps }} />
            ))}
          </div>
          <ClipLane
            clips={api.videoClips}
            pps={pps}
            tone="video"
            selectedId={api.selectedId}
            peaksFor={() => []}
            onSelect={(id, at) => {
              api.setSelectedId(id);
              api.seek(at, true);
            }}
            onReorder={(from, to) => api.reorder("video", from, to)}
            onTrim={(id, edge, value) => api.trim(id, edge, value)}
          />
          <ClipLane
            clips={api.audioClips}
            pps={pps}
            tone="audio"
            selectedId={api.selectedId}
            peaksFor={(assetId) => api.peaksByAsset[assetId] ?? []}
            onSelect={(id, at) => {
              api.setSelectedId(id);
              api.seek(at, true);
            }}
            onReorder={(from, to) => api.reorder("audio", from, to)}
            onTrim={(id, edge, value) => api.trim(id, edge, value)}
          />
          <div className="playhead" style={{ left: api.time * pps }} data-testid="playhead" />
        </div>
      </div>
      {api.videoClips.length === 0 && api.audioClips.length === 0 ? (
        <p className="lane-empty">Magnetic lanes are clear. Load the demo sequence to hear the bed and see the side fill.</p>
      ) : null}
    </div>
  );
}

function ClipLane({
  clips,
  pps,
  tone,
  selectedId,
  peaksFor,
  onSelect,
  onReorder,
  onTrim,
}: {
  clips: LaidClip[];
  pps: number;
  tone: "video" | "audio";
  selectedId: string | null;
  peaksFor: (assetId: string) => number[];
  onSelect: (id: string, time: number) => void;
  onReorder: (from: number, to: number) => void;
  onTrim: (id: string, edge: "in" | "out", value: number) => void;
}) {
  return (
    <div className={`lane lane-${tone}`}>
      {clips.map((clip, index) => (
        <ClipBlock
          key={clip.id}
          clip={clip}
          index={index}
          count={clips.length}
          pps={pps}
          tone={tone}
          selected={clip.id === selectedId}
          peaks={peaksFor(clip.assetId)}
          onSelect={onSelect}
          onReorder={onReorder}
          onTrim={onTrim}
        />
      ))}
    </div>
  );
}

function ClipBlock({
  clip,
  index,
  count,
  pps,
  tone,
  selected,
  peaks,
  onSelect,
  onReorder,
  onTrim,
}: {
  clip: LaidClip;
  index: number;
  count: number;
  pps: number;
  tone: "video" | "audio";
  selected: boolean;
  peaks: number[];
  onSelect: (id: string, time: number) => void;
  onReorder: (from: number, to: number) => void;
  onTrim: (id: string, edge: "in" | "out", value: number) => void;
}) {
  const width = Math.max(18, (clip.end - clip.start) * pps);
  return (
    <div
      className={`clip clip-${tone} ${selected ? "is-selected" : ""}`}
      style={{ left: clip.start * pps, width }}
      onPointerDown={(event) => {
        if ((event.target as HTMLElement).dataset.handle) return;
        const node = event.currentTarget;
        const startX = event.clientX;
        const pointerId = event.pointerId;
        node.setPointerCapture(pointerId);
        const parked = (clientX: number) => {
          const span = Math.max(0.001, clip.end - clip.start);
          const fraction = (clientX - node.getBoundingClientRect().left) / Math.max(1, node.getBoundingClientRect().width);
          return clip.start + Math.min(span - 0.05, Math.max(0.05, fraction * span));
        };
        const moveTarget = (clientX: number) => {
          const delta = Math.round((clientX - startX) / Math.max(48, width));
          return Math.min(count - 1, Math.max(0, index + delta));
        };
        let destination = index;
        const move = (ev: PointerEvent) => {
          destination = moveTarget(ev.clientX);
        };
        const up = (ev: PointerEvent) => {
          if (node.hasPointerCapture(pointerId)) node.releasePointerCapture(pointerId);
          window.removeEventListener("pointermove", move);
          if (Math.abs(ev.clientX - startX) < 6) onSelect(clip.id, parked(ev.clientX));
          else if (destination !== index) onReorder(index, destination);
          else onSelect(clip.id, parked(ev.clientX));
        };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up, { once: true });
      }}
    >
      <button
        type="button"
        className="trim trim-in"
        data-handle="in"
        aria-label={`Trim in ${clip.id}`}
        onPointerDown={(event) => startTrim(event, "in", clip.inPoint, pps, (value) => onTrim(clip.id, "in", value))}
      />
      <span className="clip-name">{tone === "video" ? "PIC" : "AUD"}</span>
      {tone === "audio" && peaks.length > 0 ? <Wave peaks={peaks} /> : null}
      <button
        type="button"
        className="trim trim-out"
        data-handle="out"
        aria-label={`Trim out ${clip.id}`}
        onPointerDown={(event) => startTrim(event, "out", clip.outPoint, pps, (value) => onTrim(clip.id, "out", value))}
      />
    </div>
  );
}

function startTrim(
  event: ReactPointerEvent<HTMLButtonElement>,
  _edge: "in" | "out",
  origin: number,
  pps: number,
  commit: (value: number) => void,
) {
  event.stopPropagation();
  event.preventDefault();
  const startX = event.clientX;
  const move = (ev: PointerEvent) => {
    commit(origin + (ev.clientX - startX) / pps);
  };
  window.addEventListener("pointermove", move);
  window.addEventListener(
    "pointerup",
    () => {
      window.removeEventListener("pointermove", move);
    },
    { once: true },
  );
}

function Wave({ peaks }: { peaks: number[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const width = canvas.clientWidth || 80;
    const height = canvas.clientHeight || 28;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.floor(width * ratio);
    canvas.height = Math.floor(height * ratio);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(ratio, ratio);
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = "#2ED8FF";
    peaks.forEach((peak, index) => {
      const bar = Math.max(2, peak * (height - 2));
      const x = (index / peaks.length) * width;
      ctx.fillRect(x, (height - bar) / 2, Math.max(1, width / peaks.length - 1), bar);
    });
  }, [peaks]);
  return <canvas ref={ref} className="wave" />;
}
