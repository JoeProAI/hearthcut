import postgres from "postgres";
import type { SongJob } from "./song-video";

interface Store {
  cache: Map<string, SongJob>;
  durable: Map<string, SongJob>;
}

const globalStore = globalThis as typeof globalThis & { __studioSongJobs?: Store };
let db: ReturnType<typeof postgres> | undefined;
let tableReady = false;

function store(): Store {
  if (!globalStore.__studioSongJobs) globalStore.__studioSongJobs = { cache: new Map(), durable: new Map() };
  return globalStore.__studioSongJobs;
}

function databaseUrl(): string | undefined {
  return process.env.NEON_DATABASE_URL || process.env.DATABASE_URL;
}

function redisConfig(): { url: string; token: string } | null {
  const custom = !!(process.env.UPSTASH_REDIS_REST_URL || process.env.UPSTASH_REDIS_REST_TOKEN);
  const url = custom ? process.env.UPSTASH_REDIS_REST_URL : process.env.KV_REST_API_URL;
  const token = custom ? process.env.UPSTASH_REDIS_REST_TOKEN : process.env.KV_REST_API_TOKEN;
  if (!url?.startsWith("https://") || !token) return null;
  return { url: url.replace(/\/$/, ""), token };
}

async function redis(command: unknown[]): Promise<unknown> {
  const config = redisConfig();
  if (!config) return null;
  const response = await fetch(config.url, {
    method: "POST",
    headers: { Authorization: "Bearer " + config.token, "Content-Type": "application/json" },
    body: JSON.stringify(command),
    redirect: "error",
    signal: AbortSignal.timeout(2500),
  });
  if (!response.ok) throw new Error("Song job store is unavailable.");
  const body = (await response.json()) as { result?: unknown };
  return body.result ?? null;
}

async function sql() {
  const url = databaseUrl();
  if (!url) return null;
  db ??= postgres(url, { prepare: false, max: 3, idle_timeout: 3 });
  if (!tableReady) {
    await db`CREATE TABLE IF NOT EXISTS studio_song_jobs (
      id text PRIMARY KEY,
      payload jsonb NOT NULL,
      updated_at timestamptz NOT NULL DEFAULT now()
    )`;
    tableReady = true;
  }
  return db;
}

function redisKey(id: string): string {
  return "studio:song:job:" + id;
}

function persistableSongJob(job: SongJob): SongJob {
  const payload = { ...job } as SongJob & { audioBase64?: unknown; audio?: unknown };
  delete payload.audioBase64;
  delete payload.audio;
  return payload;
}

export function publicSongJob(job: SongJob): Omit<SongJob, "ownerId" | "intakeName"> {
  const rest = { ...job };
  delete rest.ownerId;
  delete rest.intakeName;
  return rest;
}

export async function saveSongJob(job: SongJob): Promise<SongJob> {
  const payload = persistableSongJob(job);
  store().cache.set(job.id, payload);
  store().durable.set(job.id, payload);
  const pool = await sql();
  if (pool) {
    await pool`INSERT INTO studio_song_jobs (id, payload, updated_at)
      VALUES (${payload.id}, ${JSON.stringify(payload)}::text::jsonb, now())
      ON CONFLICT (id) DO UPDATE SET payload = EXCLUDED.payload, updated_at = now()`;
  } else if (redisConfig()) {
    await redis(["SET", redisKey(payload.id), JSON.stringify(payload), "EX", 86400]);
  }
  return payload;
}

export async function getSongJob(id: string): Promise<SongJob | null> {
  const cached = store().cache.get(id);
  if (cached) return cached;
  const pool = await sql();
  if (pool) {
    const [row] = await pool`SELECT payload FROM studio_song_jobs WHERE id=${id}`;
    if (row?.payload) {
      const job = row.payload as SongJob;
      store().cache.set(id, job);
      return job;
    }
  } else if (redisConfig()) {
    const raw = await redis(["GET", redisKey(id)]);
    if (typeof raw === "string") {
      const job = JSON.parse(raw) as SongJob;
      store().cache.set(id, job);
      return job;
    }
  }
  const local = store().durable.get(id) ?? null;
  if (local) store().cache.set(id, local);
  return local;
}

export function forgetSongJobCache(id: string): void {
  store().cache.delete(id);
}

export async function listSongJobs(): Promise<SongJob[]> {
  return [...store().durable.values()]
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
    .slice(0, 24);
}
