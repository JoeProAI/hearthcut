export const ratios = ["16:9", "9:16", "1:1", "4:3", "3:4", "21:9"];
export const sizes = ["2048x1152", "1152x2048", "2048x2048", "1024x1024"];
export function museQuote(kind: "video" | "image", count: number, refs: number[] = [], previous = 0) {
  if (!Number.isInteger(count)) throw Error("Use whole units.");
  if (kind === "image") {
    if (count < 1 || count > 10 || refs.length || previous) throw Error("Choose 1 to 10 images.");
    return { input: 0, units: count, credits: Math.ceil(count / 5), usd: count / 100 };
  }
  const input = refs.reduce((a, b) => a + b, previous);
  if (
    kind !== "video" ||
    count < 4 ||
    count > 30 ||
    refs.length > 5 ||
    [...refs, ...(previous === 0 ? [] : [previous])].some((n) => !Number.isFinite(n) || n < 4) ||
    input > 30
  )
    throw Error("Use 4 to 30 seconds of output and at most 30 seconds of input. Each reference needs 4 seconds.");
  const units = count + input;
  return { input, units, credits: Math.ceil(units), usd: units * 0.08 };
}
export async function inspectVideo(source: Blob | string) {
  const { Input, BlobSource, UrlSource, MP4, QTFF } = await import("mediabunny");
  const file = new Input({
    formats: [MP4, QTFF],
    source: typeof source === "string" ? new UrlSource(source) : new BlobSource(source),
  });
  try {
    const v = await file.getPrimaryVideoTrack();
    if (
      !v ||
      (await v.getRotation()) !== 0 ||
      !["1280x720", "720x1280", "720x720", "960x720", "720x960", "1680x720"].includes(
        (await v.getDisplayWidth()) + "x" + (await v.getDisplayHeight()),
      ) ||
      Math.abs((await v.computePacketStats()).averagePacketRate - 24) > 0.001
    )
      throw Error("Use unrotated 720p MP4 or MOV at 24 fps.");
    return await file.computeDuration();
  } finally {
    file.dispose();
  }
}
