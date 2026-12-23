import { createHash } from "node:crypto";

export function inviteDigest(token: unknown) {
  if (typeof token !== "string" || !/^[0-9a-f]{48}$/.test(token)) return null;
  return createHash("sha256").update(token).digest("hex");
}
export function validInvite(token: unknown, raw = process.env.STUDIO_CREW_HASHES || "") {
  const digest = inviteDigest(token);
  const list = raw.split(",").map(v => v.trim());
  return digest && list.length <= 25 && list.every(v => /^[a-f0-9]{64}$/.test(v)) && list.includes(digest)
    ? "crew:" + digest : null;
}

export function allowedSample(kind: unknown, count: unknown, references: number) {
  return references === 0 && (kind === "image" ? count === 1 : kind === "video" && (count === 4 || count === 5));
}
