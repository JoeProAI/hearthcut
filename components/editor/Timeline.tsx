"use client";

import { Film, AudioLines } from "lucide-react";
import { formatTimecode } from "@/lib/format";
import { TRANSITIONS, type LaidClip } from "@/lib/timeline";
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { EditorController } from "./use-editor";

export function Timeline({ api, zoom, edit }: { edit:()=>void; api: EditorController; zoom: number }) {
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
  const pps = zoom * Math.max(26, (width - 8) / Math.max(duration, 1));
  const inner = Math.max(width, duration * pps + 4);

  useEffect(() => {
    const node = scroller.current;
    if (!node || !api.playing) return;
    const pos = api.time * pps;
    if (pos < node.scrollLeft || pos > node.scrollLeft + node.clientWidth - 3) node.scrollLeft = Math.max(0, pos - 24);
  }, [api.time, api.playing, pps]);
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
        <span />
        <Film size={16} />
        <AudioLines size={18} />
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
            {Array.from(
              { length: Math.max(0, Math.ceil((duration * pps - 30) / pps)) },
              (_, second) =>
                second % Math.max(1, Math.ceil(55 / pps)) === 0 && (
                  <span key={second} className="ruler-mark" style={{ left: second * pps }}>
                    {formatTimecode(second).slice(3, 8)}
                  </span>
                ),
            )}
            {api.timelineBeats.map((beat) => (
              <i key={`b${beat.toFixed(3)}`} className="beat-mark" style={{ left: beat * pps }} />
            ))}
          </div>
          <ClipLane
            assetFor={api.assetFor}
            clips={api.videoClips}
            pps={pps}
            tone="video"
            selectedId={api.selectedId}
            peaksFor={() => []}
            onSelect={(id, at) => {
              api.setSelectedId(id);
              api.seek(at, true);
              edit();
            }}
            onReorder={(from, to) => api.reorder("video", from, to)}
            onTrim={(id, edge, value) => api.trim(id, edge, value)}
          />
          <ClipLane
            assetFor={api.assetFor}
            clips={api.audioClips}
            pps={pps}
            tone="audio"
            selectedId={api.selectedId}
            peaksFor={(assetId) => api.peaksByAsset[assetId] ?? []}
            onSelect={(id, at) => {
              api.setSelectedId(id);
              api.seek(at, true);
              edit();
            }}
            onReorder={(from, to) => api.reorder("audio", from, to)}
            onTrim={(id, edge, value) => api.trim(id, edge, value)}
          />
          <div className="playhead" style={{ left: api.time * pps }} data-testid="playhead" />
        </div>
      </div>
      {api.videoClips.length === 0 && api.audioClips.length === 0 ? (
        <p className="lane-empty">
          Import a clip or load the demo to start editing.
        </p>
      ) : null}
    </div>
  );
}

function ClipLane({
  assetFor,
  clips,
  pps,
  tone,
  selectedId,
  peaksFor,
  onSelect,
  onReorder,
  onTrim,
}: {
  assetFor: EditorController["assetFor"];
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
          asset={assetFor(clip.assetId)}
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
  asset,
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
  asset: ReturnType<EditorController["assetFor"]>;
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
  const transition = tone === "video" && index > 0 && clip.transitionIn !== "cut" ? TRANSITIONS[clip.transitionIn] : "";
  const width = Math.max(18, (clip.end - clip.start) * pps);
  return (
    <div
      className={`clip clip-${tone} ${selected ? "is-selected" : ""}`}
      style={{ left: clip.start * pps, width }}
      role="button"
      tabIndex={0}
      aria-label={"Edit " + tone + " · " + asset?.name + (transition ? " · " + transition : "")} aria-pressed={selected} title="Tap to edit · Drag to reorder"
      onKeyDown={(e) => {
        if (e.target===e.currentTarget && (e.key==="Enter"||e.key===" ")) { e.preventDefault(); e.stopPropagation(); onSelect(clip.id,clip.start); }
      }}
      onPointerDown={(event) => {
        if ((event.target as HTMLElement).dataset.handle) return;
        const node = event.currentTarget;
        const startX = event.clientX;
        const pointerId = event.pointerId;
        node.setPointerCapture(pointerId);
        const parked = (clientX: number) => {
          const span = Math.max(0.001, clip.end - clip.start);
          const fraction =
            (clientX - node.getBoundingClientRect().left) / Math.max(1, node.getBoundingClientRect().width);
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
          if(ev.pointerId!==pointerId)return;
          window.removeEventListener("pointercancel",up);
          window.removeEventListener("pointerup",up);
          if (node.hasPointerCapture(pointerId)) node.releasePointerCapture(pointerId);
          window.removeEventListener("pointermove", move);
          if(ev.type==="pointercancel")return;
          if (Math.abs(ev.clientX - startX) < 6) onSelect(clip.id, parked(ev.clientX));
          else if (destination !== index) onReorder(index, destination);
          else onSelect(clip.id, parked(ev.clientX));
        };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup",up);
        window.addEventListener("pointercancel",up);
      }}
    >
      <button
        type="button"
        className="trim trim-in"
        data-handle="in"
        aria-label={`Trim in ${clip.id}`}
        onPointerDown={(event) => startTrim(event, "in", clip.inPoint, pps, (value) => onTrim(clip.id, "in", value))}
      />
      {tone === "video" && asset?.url && (
        <Frames url={asset.url} start={clip.inPoint} end={clip.outPoint} width={width} />
      )}
      {transition && (
        <span className="transitionBadge" title={transition}>
          <svg width="14" height="12" viewBox="0 0 14 12" fill="currentColor" aria-hidden="true">
            <path d="M0 0 7 6 0 12ZM14 0 7 6 14 12Z" />
          </svg>
          {width >= 116 && transition}
        </span>
      )}
      <span className="clip-name">
        {tone === "video" ? String(index + 1).padStart(2, "0") + "   " : ""}
        {(width >= 117 || tone === "audio") && asset?.name.replace(/\.[^.]+$/, "")}
      </span>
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
    ctx.fillStyle = "#87ddff";
    peaks.forEach((peak, index) => {
      const bar = Math.min(height, Math.max(2, peak * height * 2.8));
      const x = (index / peaks.length) * width;
      ctx.fillRect(x, (height - bar) / 2, Math.max(1, width / peaks.length - 1), bar);
    });
  }, [peaks]);
  return <canvas ref={ref} className="wave" />;
}

// Decode a bounded number of samples independently of the playback element.
function Frames({ url, start, end, width }: { url: string; start: number; end: number; width: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const count = Math.max(1, Math.min(16, Math.round(width / 94)));
  useEffect(() => {
    const el = ref.current,
      ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    let i = 0;
    const seek = () => {
      video.currentTime = Math.min(video.duration - 0.001, start + ((end - start) * (i + 0.5)) / count);
    };
    video.onloadedmetadata = seek;
    video.onseeked = () => {
      const w = video.videoWidth,
        h = video.videoHeight,
        scale = Math.max(160 / w, 90 / h);
      ctx.drawImage(video, (w - 160 / scale) / 2, (h - 90 / scale) / 2, 160 / scale, 90 / scale, i * 160, 0, 160, 90);
      if (++i < count) seek();
    };
    video.src = url;
    return () => {
      video.onloadedmetadata = video.onseeked = null;
      video.removeAttribute("src");
      video.load();
    };
  }, [url, start, end, count]);
  return <canvas ref={ref} className="frames" width={count * 160} height={90} />;
}
