export type RecipeId = "phosphor-bars" | "volt-lattice" | "tape-sweep";

export interface RecipeFonts {
  display: string;
  mono: string;
}

export function paintRecipe(
  ctx: CanvasRenderingContext2D,
  recipe: RecipeId,
  time: number,
  fonts: RecipeFonts,
): void {
  const width = ctx.canvas.width;
  const height = ctx.canvas.height;
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#110E14";
  ctx.fillRect(0, 0, width, height);
  if (recipe === "phosphor-bars") paintBars(ctx, width, height, time, fonts);
  else if (recipe === "volt-lattice") paintLattice(ctx, width, height, time, fonts);
  else paintSweep(ctx, width, height, time, fonts);
  tapeBug(ctx, width, height, time, fonts);
}

function paintBars(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  time: number,
  fonts: RecipeFonts,
): void {
  const colors = ["#F03E2F", "#C8FF2E", "#2ED8FF", "#6B4C86", "#F5F3EE", "#F03E2F"];
  const barWidth = width / colors.length;
  colors.forEach((color, index) => {
    const shift = Math.sin(time * 1.6 + index * 0.7) * height * 0.03;
    ctx.globalAlpha = 0.92;
    ctx.fillStyle = color;
    ctx.fillRect(index * barWidth + 10, height * 0.12 + shift, barWidth - 20, height * 0.62);
  });
  ctx.globalAlpha = 1;
  const scan = (time * 180) % height;
  ctx.fillStyle = "rgba(245,243,238,0.16)";
  ctx.fillRect(0, scan, width, 10);
  ctx.fillStyle = "#F5F3EE";
  ctx.font = `700 ${Math.round(width * 0.12)}px ${fonts.display}`;
  ctx.fillText("BARS", 24, height * 0.12);
}

function paintLattice(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  time: number,
  fonts: RecipeFonts,
): void {
  ctx.fillStyle = "#1B1621";
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = "rgba(200,255,46,0.75)";
  ctx.lineWidth = 2;
  const originY = height * 0.42 + Math.sin(time) * 12;
  for (let index = 0; index <= 10; index += 1) {
    const x = (index / 10) * width;
    ctx.beginPath();
    ctx.moveTo(width / 2, originY);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let index = 0; index < 8; index += 1) {
    const y = originY + ((index + (time % 1)) / 8) * (height - originY);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
  ctx.fillStyle = "#F03E2F";
  ctx.beginPath();
  ctx.arc(width * 0.72, height * 0.22, width * 0.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#F5F3EE";
  ctx.font = `700 ${Math.round(width * 0.1)}px ${fonts.display}`;
  ctx.fillText("LATTICE", 24, height * 0.16);
}

function paintSweep(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  time: number,
  fonts: RecipeFonts,
): void {
  const gradient = ctx.createLinearGradient(0, 0, width, height);
  gradient.addColorStop(0, "#110E14");
  gradient.addColorStop(0.45, "#12343F");
  gradient.addColorStop(1, "#3A1020");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
  const sweep = ((time * 0.35) % 1.4) - 0.2;
  ctx.save();
  ctx.translate(width * sweep, 0);
  ctx.fillStyle = "rgba(240,62,47,0.85)";
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(width * 0.28, 0);
  ctx.lineTo(width * 0.08, height);
  ctx.lineTo(-width * 0.2, height);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = "#2ED8FF";
  ctx.fillRect(width * 0.12, height * 0.62, width * 0.76, height * 0.08);
  ctx.fillStyle = "#110E14";
  ctx.font = `700 ${Math.round(width * 0.09)}px ${fonts.display}`;
  ctx.fillText("TAPE", 36, height * 0.28);
  ctx.fillStyle = "#C8FF2E";
  ctx.font = `600 ${Math.round(width * 0.05)}px ${fonts.mono}`;
  ctx.fillText(time.toFixed(2), 36, height * 0.36);
}

function tapeBug(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  time: number,
  fonts: RecipeFonts,
): void {
  ctx.fillStyle = "rgba(7,6,10,0.72)";
  ctx.fillRect(16, height - 58, 168, 36);
  ctx.fillStyle = "#C8FF2E";
  ctx.font = `600 18px ${fonts.mono}`;
  const seconds = Math.max(0, time);
  const text = `HC ${seconds.toFixed(2)}`;
  ctx.fillText(text, 28, height - 34);
}
