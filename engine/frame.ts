import type { AspectId } from "@/lib/types";
import type { Grade } from "@/lib/timeline";

export interface FrameFonts {
  display: string;
  ui: string;
  mono: string;
}

export function paintFramed(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  grade: Grade,
  options: {
    blurFill: boolean;
    caption: string | null;
    guides: boolean;
    beat: number;
    aspect: AspectId;
    fonts: FrameFonts;
  },
): void {
  const width = ctx.canvas.width;
  const height = ctx.canvas.height;
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#110E14";
  ctx.fillRect(0, 0, width, height);
  if (options.blurFill) {
    ctx.save();
    ctx.filter = "blur(18px) brightness(0.55) saturate(1.25)";
    const cover = Math.max(width / sourceWidth, height / sourceHeight);
    const coverWidth = sourceWidth * cover;
    const coverHeight = sourceHeight * cover;
    ctx.drawImage(source, (width - coverWidth) / 2, (height - coverHeight) / 2, coverWidth, coverHeight);
    ctx.restore();
    const vignette = ctx.createRadialGradient(
      width / 2,
      height / 2,
      Math.min(width, height) * 0.2,
      width / 2,
      height / 2,
      Math.max(width, height) * 0.68,
    );
    vignette.addColorStop(0, "rgba(17,14,20,0.04)");
    vignette.addColorStop(1, "rgba(17,14,20,0.78)");
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, width, height);
  }
  ctx.save();
  ctx.filter = `contrast(${grade.contrast}) saturate(${grade.saturation})`;
  const scale = height / sourceHeight;
  const drawnWidth = sourceWidth * scale;
  const dx = (width - drawnWidth) / 2;
  ctx.drawImage(source, dx, 0, drawnWidth, height);
  if (grade.sharpen > 0.02) {
    ctx.globalCompositeOperation = "overlay";
    ctx.globalAlpha = Math.min(0.4, grade.sharpen * 0.45);
    ctx.filter = `contrast(${grade.contrast * 1.35}) saturate(${grade.saturation})`;
    ctx.drawImage(source, dx, 0, drawnWidth, height);
  }
  ctx.restore();
  if (options.caption) drawCaption(ctx, options.caption, width, height, options.fonts);
  if (options.guides) drawGuides(ctx, width, height, options.aspect, options.fonts);
  if (options.beat > 0.04) {
    ctx.strokeStyle = `rgba(200,255,46,${options.beat})`;
    ctx.lineWidth = Math.max(3, width * 0.008);
    ctx.strokeRect(8, 8, width - 16, height - 16);
  }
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
  ctx.fillStyle = "rgba(17,14,20,0.82)";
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
  ctx.strokeStyle = "rgba(46,216,255,0.9)";
  for (const inset of [0.05, 0.1]) {
    ctx.strokeRect(width * inset, height * inset, width * (1 - inset * 2), height * (1 - inset * 2));
  }
  ctx.setLineDash([]);
  const bottom = aspect === "16:9" ? 0.1 : 0.18;
  ctx.fillStyle = "rgba(17,14,20,0.42)";
  ctx.fillRect(0, 0, width, height * 0.1);
  ctx.fillRect(0, height * (1 - bottom), width, height * bottom);
  ctx.fillStyle = "#2ED8FF";
  ctx.font = `600 ${Math.max(11, Math.round(height * 0.02))}px ${fonts.mono}`;
  ctx.fillText("SAFE", width * 0.12, height * (1 - bottom) + Math.max(16, height * 0.028));
  ctx.restore();
}
