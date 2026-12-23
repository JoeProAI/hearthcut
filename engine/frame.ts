import type { AspectId } from "@/lib/types";
import type { LaidClip, transitionAt } from "@/lib/timeline";

export interface FrameFonts {
  display: string;
  ui: string;
  mono: string;
}

export interface Picture {
  source: CanvasImageSource;
  width: number;
  height: number;
  clip: LaidClip;
}

interface FrameOptions {
  blurFill: boolean;
  caption: string | null;
  guides: boolean;
  aspect: AspectId;
  fonts: FrameFonts;
  frame: number;
}

const filters = {
  none: "",
  "35mm-warm": "sepia(38%) saturate(138%) contrast(105%)",
  "teal-cinema": "contrast(114%) saturate(90%)",
  "noir-bw": "grayscale(100%) contrast(133%)",
  "night-glow": "brightness(75%) saturate(140%) contrast(113%)",
};

const layers = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();

// Finish each shot independently so its blend mode never affects its neighbor.
// A single opaque base plus one alpha pass gives a true linear crossfade.
export function paintFramed(
  ctx: CanvasRenderingContext2D,
  base: Picture,
  options: FrameOptions,
  mix: ReturnType<typeof transitionAt>,
  incoming?: Picture,
) {
  const { width, height } = ctx.canvas;
  paintPicture(ctx, base, options);
  if (mix && incoming) {
    let layer = layers.get(ctx.canvas);
    if (!layer) {
      layer = document.createElement("canvas");
      layers.set(ctx.canvas, layer);
    }
    if (layer.width !== width || layer.height !== height) {
      layer.width = width;
      layer.height = height;
    }
    paintPicture(layer.getContext("2d")!, incoming, options);
    ctx.save();
    ctx.globalAlpha = mix.inOpacity;
    ctx.drawImage(layer, 0, 0);
    ctx.restore();
  } else if (mix && (mix.black || mix.white)) {
    ctx.save();
    ctx.globalAlpha = mix.black || mix.white;
    ctx.fillStyle = mix.black ? "#000" : "#fff";
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }
  if (options.caption) drawCaption(ctx, options.caption, width, height, options.fonts);
  if (options.guides) drawGuides(ctx, width, height, options.aspect, options.fonts);
}

function paintPicture(ctx: CanvasRenderingContext2D, picture: Picture, options: FrameOptions) {
  const { source, width: sourceWidth, height: sourceHeight, clip } = picture;
  const { grade, look, blendMode, grain, vignette } = clip;
  const { width, height } = ctx.canvas;
  ctx.fillStyle = "#110E14";
  ctx.fillRect(0, 0, width, height);
  // Supply a photographic backing even when the side-fill stage is off.
  const drawnWidth = sourceWidth * height / sourceHeight;
  if ((options.blurFill && drawnWidth < width) || blendMode !== "source-over") {
    ctx.save();
    const cover = Math.max(width / sourceWidth, height / sourceHeight);
    const w = sourceWidth * cover;
    const h = sourceHeight * cover;
    ctx.filter = `blur(${height / 50}px) brightness(${blendMode === "source-over" ? 0.55 : 0.9}) saturate(1.25) ${filters[look]}`;
    ctx.drawImage(source, (width - w) / 2, (height - h) / 2, w, h);
    ctx.restore();
    if (blendMode === "source-over") shadeEdges(ctx, 0.78);
  }
  ctx.save();
  const filter = `saturate(${grade.saturation}) ${filters[look]}`;
  if (grade.contrast !== 1 || grade.saturation !== 1 || look !== "none")
    ctx.filter = `contrast(${grade.contrast}) ${filter}`;
  ctx.globalCompositeOperation = blendMode;
  const dx = (width - drawnWidth) / 2;
  ctx.drawImage(source, dx, 0, drawnWidth, height);
  if (grade.sharpen > 0.02) {
    ctx.globalCompositeOperation = "overlay";
    ctx.globalAlpha = Math.min(0.4, grade.sharpen * 0.45);
    ctx.filter = `contrast(${grade.contrast * 1.35}) ${filter}`;
    ctx.drawImage(source, dx, 0, drawnWidth, height);
  }
  ctx.restore();
  if (look === "teal-cinema" || look === "night-glow") {
    ctx.save();
    const night = look === "night-glow";
    ctx.globalCompositeOperation = night ? "screen" : "soft-light";
    const wash = ctx.createLinearGradient(0, height, width, 0);
    wash.addColorStop(0, night ? "#143774" : "#009caa");
    wash.addColorStop(1, night ? "#60144155" : "#ffa85588");
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }
  if (vignette) shadeEdges(ctx, vignette / 100);
  if (grain) paintGrain(ctx, options.frame, grain);
}

function shadeEdges(ctx: CanvasRenderingContext2D, strength: number) {
  ctx.save();
  // Elliptical falloff follows the frame in portrait and landscape.
  ctx.scale(ctx.canvas.width, ctx.canvas.height);
  const shade = ctx.createRadialGradient(.5, .5, .18, .5, .5, .7);
  shade.addColorStop(0, "transparent");
  shade.addColorStop(1, `rgba(0,0,0,${strength})`);
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, 1, 1);
  ctx.restore();
}

// One small tile per timeline frame, independent of playback/encoding order.
export function grainPixels(bytes: Uint8ClampedArray, frame: number) {
  let state = Math.imul(frame + 1, 0x9e3779b1);
  for (let i = 0; i < bytes.length; i += 4) {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    bytes[i] = bytes[i + 1] = bytes[i + 2] = state >>> 24;
    bytes[i + 3] = 255;
  }
}

let tile: HTMLCanvasElement | undefined;
let grainFrame = -1;
function paintGrain(ctx: CanvasRenderingContext2D, frame: number, amount: number) {
  if (!tile) {
    tile = document.createElement("canvas");
    tile.width = tile.height = 192;
  }
  if (frame !== grainFrame) {
    const noise = tile.getContext("2d")!;
    const pixels = noise.createImageData(tile.width, tile.height);
    grainPixels(pixels.data, frame);
    noise.putImageData(pixels, 0, 0);
    grainFrame = frame;
  }
  ctx.save();
  ctx.globalCompositeOperation = "overlay";
  ctx.globalAlpha = amount / 300;
  ctx.fillStyle = ctx.createPattern(tile, "repeat")!;
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.restore();
}

export function paintIdle(ctx: CanvasRenderingContext2D): void {
  const width = ctx.canvas.width;
  const height = ctx.canvas.height;
  ctx.fillStyle = "#07060A";
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = "rgba(200,255,46,0.16)";
  ctx.lineWidth = 1;
  for (let x = 0; x <= width; x += 28) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let y = 0; y <= height; y += 28) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
}

function drawCaption(
  ctx: CanvasRenderingContext2D,
  caption: string,
  width: number,
  height: number,
  fonts: FrameFonts,
): void {
  const y = height * 0.78;
  const boxHeight = Math.max(36, height * 0.07);
  ctx.fillStyle = "rgba(3,4,10,0.82)";
  ctx.fillRect(width * 0.08, y - boxHeight * 0.72, width * 0.84, boxHeight);
  ctx.fillStyle = "#F5F3EE";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `700 ${Math.max(18, Math.round(height * 0.042))}px ${fonts.ui}`;
  ctx.fillText(caption, width / 2, y);
  ctx.textAlign = "start";
  ctx.textBaseline = "alphabetic";
}

function drawGuides(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  aspect: AspectId,
  fonts: FrameFonts,
): void {
  ctx.save();
  ctx.setLineDash([7, 6]);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "rgba(159,232,255,0.9)";
  for (const inset of [0.05, 0.1]) {
    ctx.strokeRect(width * inset, height * inset, width * (1 - inset * 2), height * (1 - inset * 2));
  }
  ctx.setLineDash([]);
  const bottom = aspect === "16:9" ? 0.1 : 0.18;
  ctx.fillStyle = "rgba(3,4,10,0.42)";
  ctx.fillRect(0, 0, width, height * 0.1);
  ctx.fillRect(0, height * (1 - bottom), width, height * bottom);
  ctx.fillStyle = "#9fe8ff";
  ctx.font = `600 ${Math.max(11, Math.round(height * 0.02))}px ${fonts.mono}`;
  ctx.fillText("SAFE", width * 0.12, height * (1 - bottom) + Math.max(16, height * 0.028));
  ctx.restore();
}
