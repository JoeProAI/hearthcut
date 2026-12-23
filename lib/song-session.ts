import { createHmac, timingSafeEqual } from "node:crypto";
import { workspaceIdFrom } from "./workspace";

export const SONG_SESSION_COOKIE = "hc_song";
const COOKIE_MAX_AGE = 7 * 24 * 60 * 60;
const ANON_ID = /^anon:[a-f0-9-]{36}$/;

export interface SongOwner {
  id: string;
  cookie?: string;
}

function songSessionSecret(): string {
  return (
    process.env.SONG_SESSION_SECRET ||
    process.env.STRIPE_SECRET_KEY ||
    process.env.DATABASE_URL ||
    process.env.NEON_DATABASE_URL ||
    "hearthcut-dev-song-session"
  );
}

function signAnonId(id: string): string {
  return createHmac("sha256", songSessionSecret()).update(id).digest("base64url");
}

function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function readCookie(request: Request, name: string): string | undefined {
  const header = request.headers.get("cookie");
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}

export function verifySongSessionCookie(value: string | undefined): string | null {
  if (!value) return null;
  const split = value.lastIndexOf(".");
  if (split <= 0) return null;
  const id = value.slice(0, split);
  const signature = value.slice(split + 1);
  if (!ANON_ID.test(id) || !signature) return null;
  return safeEqual(signature, signAnonId(id)) ? id : null;
}

export function songSessionCookie(id: string): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${SONG_SESSION_COOKIE}=${encodeURIComponent(`${id}.${signAnonId(id)}`)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${COOKIE_MAX_AGE}${secure}`;
}

export async function songOwnerFrom(request: Request, issue = false): Promise<SongOwner | null> {
  try {
    const workspace = await workspaceIdFrom(request);
    if ("id" in workspace && workspace.person) return { id: workspace.id };
  } catch {
    /* Route tests may run without the Next cookie store. */
  }
  const existing = verifySongSessionCookie(readCookie(request, SONG_SESSION_COOKIE));
  if (existing) return { id: existing };
  if (!issue) return null;
  const id = "anon:" + crypto.randomUUID();
  return { id, cookie: songSessionCookie(id) };
}

export function attachSongCookie(response: Response, owner: SongOwner | null | undefined): Response {
  if (owner?.cookie) response.headers.append("Set-Cookie", owner.cookie);
  return response;
}
