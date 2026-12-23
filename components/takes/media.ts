import { clamp, duration, FPS, type Sample, type Plan } from "../../lib/takes";
export type Frame = Sample & { canvas: HTMLCanvasElement };
function ready(v: HTMLVideoElement, name: string) {
  return new Promise<void>((resolve, reject) => {
    const done = () => {
      clearTimeout(timer);
      v.removeEventListener(name, ok);
      v.removeEventListener("error", bad);
    };
    const ok = () => {
        done();
        resolve();
      },
      bad = () => {
        done();
        reject(Error("Could not decode the clip. Try H.264 MP4 or WebM."));
      };
    const timer = setTimeout(bad, 12000);
    v.addEventListener(name, ok);
    v.addEventListener("error", bad);
  });
}
async function audio(file: Blob | undefined) {
  if (!file) return null;
  try {
    const buffer = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(await file.arrayBuffer());
    return buffer.getChannelData(0);
  } catch {
    return null;
  }
}
export async function sample(url: string, file: Blob | undefined, onProgress: (n: number) => void) {
  const v = document.createElement("video");
  v.muted = true;
  v.playsInline = true;
  v.preload = "auto";
  const loaded = ready(v, "loadeddata");
  v.src = url;
  try {
    await loaded;
    if (!Number.isFinite(v.duration) || v.duration < 2 || v.duration > 30.05 || !v.videoWidth)
      throw Error("This study takes 2 to 30 seconds of video.");
    const waveform = audio(file);
    const frames: Frame[] = [],
      n = Math.floor(v.duration * FPS);
    const scale = Math.min(400 / Math.max(v.videoWidth, v.videoHeight), 1);
    const probe = document.createElement("canvas");
    probe.width = 48;
    probe.height = 28;
    const ctx = probe.getContext("2d", { willReadFrequently: true })!;
    let prev: number[] = [];
    // Decode uploads in order. Seeking on every sample decodes the same GOP repeatedly.
    let streaming = false;
    if (file) {
      v.playbackRate = 2;
      try {
        await v.play();
        streaming = true;
      } catch {
        v.pause();
      }
    }
    for (let i = 0; i < n; i++) {
      if (streaming) {
        const deadline = performance.now() + 1200;
        while (v.currentTime < i / FPS && !v.ended && performance.now() < deadline) {
          await new Promise((r) => setTimeout(r, 8));
        }
        if (Math.abs(v.currentTime - i / FPS) > 0.11) {
          v.pause();
          streaming = false;
        }
      }
      if (!streaming && (i || v.currentTime > 0.11)) {
        const sought = ready(v, "seeked");
        v.currentTime = i / FPS;
        await sought;
        if (file && v.paused && i % 8 === 0) {
          try {
            await v.play();
            streaming = true;
          } catch {
            v.pause();
          }
        }
      }
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(v.videoWidth * scale));
      canvas.height = Math.max(1, Math.round(v.videoHeight * scale));
      canvas.getContext("2d")!.drawImage(v, 0, 0, canvas.width, canvas.height);
      ctx.drawImage(canvas, 0, 0, 48, 28);
      const pixels = ctx.getImageData(0, 0, 48, 28).data,
        luma: number[] = [],
        signature = Array(24).fill(0);
      let motion = 0,
        edge = 0,
        x = 0,
        y = 0,
        weight = 0,
        active = 0;
      for (let k = 0; k < 48 * 28; k++) {
        const u = k % 48,
          b = Math.floor(k / 48);
        const g = (pixels[4 * k] + 2 * pixels[4 * k + 1] + pixels[4 * k + 2]) / 1020;
        luma.push(g);
        signature[Math.floor(u / 8) + 6 * Math.floor(b / 7)] += g / 56;
        const diff = Math.abs(g - (prev[k] ?? g));
        const detail = u && b ? Math.abs(2 * g - luma[k - 1] - luma[k - 48]) : 0;
        edge += detail;
        motion += diff;
        if (diff > 0.045) {
          const w = diff * (detail + 0.04);
          weight += w;
          x += ((u + 0.5) * w) / 48;
          y += ((b + 0.5) * w) / 28;
          active++;
        }
      }
      const tracked = active > 8 && active < 720,
        prior = frames.at(-1);
      const smooth = prior?.tracked && tracked ? 0.65 : 0;
      frames.push({
        canvas,
        signature,
        edge,
        motion: active > 900 ? 0 : motion / 1344,
        audio: 0,
        tracked,
        x: tracked ? (prior?.x || 0) * smooth + (x / weight) * (1 - smooth) : 0.5,
        y: tracked ? (prior?.y || 0) * smooth + (y / weight) * (1 - smooth) : 0.5,
      });
      prev = luma;
      onProgress((i + 1) / n);
    }
    const pcm = await waveform;
    if (pcm)
      frames.forEach((f, i) => {
        let e = 0;
        for (let j = 2000 * i; j < 2000 * (i + 1); j++) e += (pcm[j] || 0) ** 2;
        f.audio = Math.sqrt(e / 2000);
      });
    return frames;
  } finally {
    v.removeAttribute("src");
    v.load();
  }
}
export type Look = {
  title: string;
  caption: string;
  accent: string;
  pin: number | null;
  shape: "16:9" | "1:1" | "9:16";
};
export function paint(c: HTMLCanvasElement, f: Frame[], plan: Plan, k: number, t: number, look: Look) {
  const ctx = c.getContext("2d")!,
    len = duration(plan.beats);
  let local = t % len;
  const b =
    plan.beats.find((o) => {
      if (local < o.end - o.start) return true;
      local -= o.end - o.start;
      return false;
    }) || plan.beats[0];
  const time = b.start + local;
  const at = (s: number) => f[clamp(Math.floor(s * FPS + 0.00001), 0, f.length - 1)];
  const frame = at(time),
    zoom = 1 + (b.zoom - 1) * clamp(1 - Math.abs(time - b.peak) / 0.45, 0, 1);
  const ratio = k === 3 ? 9 / 16 : look.shape === "1:1" ? 1 : look.shape === "9:16" ? 9 / 16 : 16 / 9;
  const h = ratio < 1 ? 400 : ratio === 1 ? 320 : 225,
    w = Math.round(h * ratio);
  if (c.width !== w || c.height !== h) {
    c.width = w;
    c.height = h;
  }
  ctx.fillStyle = "#03040a";
  ctx.fillRect(0, 0, w, h);
  function draw(q: Frame) {
    const { width: sw, height: sh } = q.canvas;
    const fit = (ratio < 1 && !q.tracked && look.pin === null) || sw / sh < ratio - 0.12;
    const s = (fit ? Math.min : Math.max)(w / sw, h / sh) * zoom;
    const x = ratio < 1 ? (look.pin ?? q.x) : 0.5,
      y = ratio < 1 ? q.y : 0.5;
    const pos = (size: number, src: number, focus: number) =>
      size >= src ? (size - src) / 2 : clamp(size / 2 - src * focus, size - src, 0);
    ctx.drawImage(q.canvas, pos(w, sw * s, x), pos(h, sh * s, y), sw * s, sh * s);
  }
  ctx.save();
  if (k === 5) ctx.filter = "contrast(1.25) saturate(1.18)";
  draw(frame);
  if (plan.loop && len > 0.4 && t % len > len - 0.22) {
    ctx.globalAlpha = 1 - (len - (t % len)) / 0.22;
    draw(at(plan.beats[0].start));
  }
  ctx.restore();
  if (k === 4 && look.caption.trim()) {
    const words = look.caption.trim().split(/\s+/),
      j = Math.floor(((t % len) / len) * words.length),
      start = j - (j % 3);
    const group = words.slice(start, start + 3);
    ctx.font = "bold 22px sans-serif";
    const total = ctx.measureText(group.join(" ")).width;
    ctx.save();
    ctx.translate(w / 2, h * 0.75);
    ctx.scale(Math.min(1, (w * 0.93) / (total + 20)), Math.min(1, (w * 0.93) / (total + 20)));
    ctx.fillStyle = "#040817dd";
    ctx.fillRect(-total / 2 - 10, -24, total + 20, 34);
    let x = -total / 2;
    group.forEach((word, i) => {
      ctx.fillStyle = i + start === j ? look.accent : "#ffffff";
      ctx.fillText(word, x, 0);
      x += ctx.measureText(word + " ").width;
    });
    ctx.restore();
  }
  if (k === 5 && look.title.trim()) {
    const shade = ctx.createLinearGradient(0, h * 0.4, 0, h);
    shade.addColorStop(0, "#0000");
    shade.addColorStop(1, "#02051bdd");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#fff";
    ctx.font = '900 53px "Big Shoulders Variable",sans-serif';
    ctx.fillText(look.title.toUpperCase(), w * 0.045, h * 0.9, w * 0.91);
  }
}
