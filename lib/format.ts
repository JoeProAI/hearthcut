export function formatTimecode(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) seconds = 0;
  const centiTotal = Math.round(seconds * 100);
  const centi = centiTotal % 100;
  const whole = Math.floor(centiTotal / 100);
  const secs = whole % 60;
  const mins = Math.floor(whole / 60) % 60;
  const hours = Math.floor(whole / 3600);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(hours)}:${pad(mins)}:${pad(secs)}.${pad(centi)}`;
}

export function formatHms(seconds: number): string {
  return formatTimecode(seconds).slice(0, 8);
}

export function formatUsd(amount: number): string {
  if (!Number.isFinite(amount)) return "$0.0000";
  return `$${amount.toFixed(4)}`;
}

export function formatUsdRange(low: number, high: number): string {
  const left = formatUsd(low);
  const right = formatUsd(high);
  return left === right ? left : `${left}–${right}`;
}

export function formatHourlyRange(low: number, high: number): string {
  const left = `$${low.toFixed(2)}`;
  const right = `$${high.toFixed(2)}`;
  return left === right ? `${left}/hr` : `${left}–${right}/hr`;
}

export function slugify(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return slug || "hearthcut";
}

export function evenDimension(value: number, fallback: number): number {
  const rounded = Math.round(Number.isFinite(value) && value > 0 ? value : fallback);
  const clamped = Math.max(2, Math.min(4096, rounded));
  return clamped % 2 === 0 ? clamped : clamped - 1;
}
