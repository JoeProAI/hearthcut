import { useEffect, useRef, useState } from "react";
import type { EditorController } from "./use-editor";

export function Compare({ api }: { api: EditorController }) {
  const canvas = useRef<HTMLCanvasElement>(null),
    point = useRef({ x: 0.5, y: 0.5 }),
    time = useRef(0);
  const [wipe, split] = useState(50),
    [error, say] = useState("");
  const pair = api.comparison;
  const clip = api.videoClips.find((c) => c.id === pair?.id);
  const a = pair && api.assetFor(pair.before.assetId)?.url,
    b = pair && api.assetFor(pair.after)?.url;
  const offset = pair?.before.inPoint || 0;
  time.current = clip ? Math.max(0, Math.min(clip.end - clip.start - 0.001, api.time - clip.start)) + clip.inPoint : 0;
  const visible = !!clip && api.time >= clip.start && api.time <= clip.end;
  const seam = useRef(0.5);
  seam.current = wipe / 100;
  useEffect(() => {
    const el = canvas.current,
      ctx = el?.getContext("2d");
    if (!el || !ctx || !a || !b) return;
    let live = true,
      id = 0;
    const videos = [a, b].map((url) => {
      const v = document.createElement("video");
      v.muted = true;
      v.playsInline = true;
      v.preload = "auto";
      v.src = url;
      v.onerror = () => say("Could not decode comparison.");
      return v;
    });
    let shown = -1;
    function paint() {
      if (!live || !ctx || !el) return;
      id = requestAnimationFrame(paint);
      if (videos.some((v) => v.readyState < 2 || v.seeking)) return;
      const [before, after] = videos;
      const w = after.videoWidth,
        h = after.videoHeight;
      if (el.width !== w || el.height !== h) {
        el.width = w;
        el.height = h;
      }
      const x = w * point.current.x,
        y = h * point.current.y;
      const cut = seam.current * w,
        scale = w / Math.max(1, el.clientWidth);
      function draw() {
        ctx!.drawImage(after, 0, 0, w, h);
        ctx!.save();
        ctx!.beginPath();
        ctx!.rect(0, 0, cut, h);
        ctx!.clip();
        ctx!.drawImage(before, 0, 0, w, h);
        ctx!.restore();
        ctx!.fillStyle = "#9fe8ff";
        ctx!.fillRect(cut, 0, scale * 1.5, h);
      }
      draw();
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, Math.min(w * 0.24, 84 * scale), 0, Math.PI * 2);
      ctx.strokeStyle = "white";
      ctx.lineWidth = 3 * scale;
      ctx.stroke();
      ctx.clip();
      ctx.translate(-2 * x, -2 * y);
      ctx.scale(3, 3);
      draw();
      ctx.restore();
      const target = time.current;
      if (Math.abs(target - shown) > 0.001) {
        shown = target;
        videos.forEach((v, i) => {
          v.currentTime = Math.min(v.duration - 0.001, target + (i ? 0 : offset));
        });
      }
    }
    paint();
    return () => {
      live = false;
      cancelAnimationFrame(id);
      videos.forEach((v) => {
        v.onerror = null;
        v.removeAttribute("src");
        v.load();
      });
    };
  }, [a, b, offset, visible]);
  if (!visible || !a || !b) return null;
  return (
    <div className="comparison">
      <canvas
        ref={canvas}
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          point.current = { x: (e.clientX - box.left) / box.width, y: (e.clientY - box.top) / box.height };
          if (e.buttons) split(Math.round(point.current.x * 100));
        }}
      />
      <label>
        {error || "Before"}{" "}
        <input type="range" aria-label="Compare wipe" value={wipe} onChange={(e) => split(+e.target.value)} /> After ·
        3×
      </label>
    </div>
  );
}
