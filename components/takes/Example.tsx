"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Pause, Play } from "lucide-react";
import { findMoments, makePlans, FPS, duration, type Plan } from "../../lib/takes";
import { paint, sample, type Frame, type Look } from "./media";

const scenes = ["8150552", "8677886", "4440999", "4873241"];
const labels = ["Action first", "Montage", "Looping GIF", "Vertical", "Captions", "Cover photo"];
const look: Look = {
  pin: null,
  shape: "16:9",
  title: "Last light",
  caption: "One last wave before the sun goes down",
  accent: "#ffdf63",
};

export function Example({ open }: { open: (index: number, frames?: Frame[]) => void }) {
  const [data, set] = useState<{ frames: Frame[]; plans: Plan[] }>();
  const [failed, fail] = useState(false);
  const [playing, toggle] = useState(false);
  const [hover, point] = useState(-1);
  const grid = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let stopped = false;
    const timer = setTimeout(async () => {
      try {
        const frames: Frame[] = [];
        for (const id of scenes) {
          if (stopped) return;
          frames.push(...(await sample("/reel/" + id + ".webm", undefined, () => {})));
        }
        if (!stopped) set({ frames, plans: makePlans(frames, findMoments(frames), 1) });
      } catch {
        if (!stopped) fail(true);
      }
    }, 0);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, []);
  useEffect(() => {
    if (!data) return;
    const nodes = grid.current!.querySelectorAll("canvas");
    const start = performance.now();
    const tick = () => {
      if (document.hidden) return;
      const t = (performance.now() - start) / 1000;
      nodes.forEach((node, i) => {
        const p = data.plans[i];
        const still = [0.5, 0.08, 0.85, 0.8, 0.1, 0][i];
        paint(
          node,
          data.frames,
          p,
          i,
          i !== 5 && (playing || hover === i) ? t : Math.min(still, duration(p.beats) - 0.01),
          look,
        );
      });
    };
    tick();
    document.addEventListener("visibilitychange", tick);
    const timer = playing || hover >= 0 ? setInterval(tick, 1000 / FPS) : undefined;
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [data, playing, hover]);
  return (
    <div className="example">
      <div className="sampleTitle">
        <strong>Six Takes · One clip, five cuts and a cover</strong>
        {data && (
          <button onClick={() => toggle(!playing)}>
            {playing ? <Pause size={14} /> : <Play size={14} />} {playing ? "Pause" : "Play all"}
          </button>
        )}
      </div>
      {failed ? (
        <p role="status">The sample could not load. Try a local MP4 or WebM.</p>
      ) : (
        <div className="proof" ref={grid}>
          {labels.map((label, i) => (
            <button
              key={label}
              onClick={() => open(i, data?.frames)}
              aria-label={"Open sample · " + label}
              onMouseEnter={() => point(i)}
              onMouseLeave={() => point(-1)}
              onFocus={() => point(i)}
              onBlur={() => point(-1)}
            >
              <span className="proofImage">
                <canvas hidden={!data} />
                {!data && <span>Preparing…</span>}
              </span>
              <span>
                {label}
                <ArrowUpRight size={15} />
              </span>
            </button>
          ))}
        </div>
      )}
      {!failed && (
        <small>
          {data ? "Choose a result to edit or download it free." : "Preparing six previews in your browser…"}
        </small>
      )}
    </div>
  );
}
