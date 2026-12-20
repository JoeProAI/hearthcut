export const offers = {
  free: { name: "Free", dollars: 0, images: 10, videos: 2, monthly: false },
  boost: { name: "Project Pack", dollars: 3, images: 20, videos: 4, monthly: false },
  creator: { name: "Creator", dollars: 9, images: 200, videos: 25, monthly: true },
  pro: { name: "Pro", dollars: 29, images: 750, videos: 100, monthly: true },
} as const;
export type Offer = keyof typeof offers;
export type Resource = "images" | "videos";
export type Bundle = {
  id: string;
  offer: Offer;
  images: number;
  videos: number;
  starts: number;
  ends: number | null;
};
export function bundle(offer: Offer, id: string, starts: number, ends: number | null): Bundle {
  if (
    !Object.hasOwn(offers, offer) ||
    !id ||
    !Number.isSafeInteger(starts) ||
    starts < 0 ||
    (offers[offer].monthly
      ? !Number.isSafeInteger(ends) || ends! <= starts || ends! - starts > 32 * 86400000
      : ends !== null)
  )
    throw Error("Invalid allowance period");
  const { images, videos } = offers[offer];
  return { id, offer, images, videos, starts, ends };
}
export function allowance(bundles: Bundle[], now = Date.now()) {
  const active = bundles
    .filter((b) => b.starts <= now && (b.ends === null || b.ends > now))
    .sort((a, b) => (a.ends ?? Infinity) - (b.ends ?? Infinity));
  const plan = active.find((b) => b.offer === "pro") ?? active.find((b) => b.offer === "creator");
  const total = (key: Resource) => active.reduce((n, b) => n + b[key], 0);
  return {
    images: total("images"),
    videos: total("videos"),
    plan: plan?.offer ?? "free",
    expires: plan?.ends ?? null,
    paidImages: active.some((b) => b.offer !== "free" && b.images > 0),
    paidVideos: active.some((b) => b.offer !== "free" && b.videos > 0),
  };
}
export function takeUnit(bundles: Bundle[], resource: Resource, now = Date.now()) {
  // Use expiring monthly units, then purchased packs, then free units.
  const source = bundles
    .filter((b) => b.starts <= now && (b.ends === null || b.ends > now) && b[resource] > 0)
    .sort(
      (a, b) =>
        Number(a.offer === "free") - Number(b.offer === "free") ||
        (a.ends ?? Infinity) - (b.ends ?? Infinity),
    )[0];
  if (!source) return null;
  source[resource]--;
  return source;
}
export function returnUnit(bundles: Bundle[], id: string, resource: Resource) {
  const source = bundles.find((b) => b.id === id);
  if (!source || source[resource] >= offers[source.offer][resource]) throw Error("Invalid allowance refund");
  source[resource]++;
}

export function estimateVideos(count: number) {
  const plans = ["free", "creator", "pro"] as const;
  return plans
    .map((id) => {
      const extra = Math.max(0, count - offers.free.videos - (id === "free" ? 0 : offers[id].videos));
      const packs = Math.ceil(extra / offers.boost.videos);
      const dollars = offers[id].dollars + packs * offers.boost.dollars;
      const label = [
        id === "free" ? "" : offers[id].name,
        packs ? packs + " Project Pack" + (packs === 1 ? "" : "s") : "",
      ]
        .filter(Boolean)
        .join(" + ");
      return { dollars, packs, label };
    })
    .sort((a, b) => a.dollars - b.dollars || a.packs - b.packs)[0];
}
