import postgres from "postgres";
import { storage } from "./media";

export const SONG_AUDIO_TTL_MS = 60 * 60 * 1000;

interface MemoryMedia {
  objects: Map<string, Buffer>;
}

interface IntakeRecord {
  ownerId: string;
  name: string;
  jobId?: string;
  createdAt: number;
}

interface IntakeStore {
  records: Map<string, IntakeRecord>;
  bytes: Map<string, Buffer>;
}

const globalMedia = globalThis as typeof globalThis & {
  __studioSongMedia?: MemoryMedia;
  __studioSongIntake?: IntakeStore;
};

let db: ReturnType<typeof postgres> | undefined;
let tableReady = false;

function memory(): MemoryMedia {
  if (!globalMedia.__studioSongMedia) globalMedia.__studioSongMedia = { objects: new Map() };
  return globalMedia.__studioSongMedia;
}

function intake(): IntakeStore {
  if (!globalMedia.__studioSongIntake) globalMedia.__studioSongIntake = { records: new Map(), bytes: new Map() };
  return globalMedia.__studioSongIntake;
}

function workspaceFor(jobId: string): string {
  return "song:" + jobId;
}

export function songAudioWorkspace(ownerId: string): string {
  return "song-audio:" + ownerId;
}

function key(jobId: string, name: string): string {
  return jobId + "/" + name;
}

function intakeKey(ownerId: string, name: string): string {
  return ownerId + "/" + name;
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
  if (!response.ok) throw new Error("Song audio store is unavailable.");
  const body = (await response.json()) as { result?: unknown };
  return body.result ?? null;
}

async function sql() {
  const url = databaseUrl();
  if (!url) return null;
  db ??= postgres(url, { prepare: false, max: 3, idle_timeout: 3 });
  if (!tableReady) {
    await db`CREATE TABLE IF NOT EXISTS studio_song_audio (
      owner_id text NOT NULL,
      name text NOT NULL,
      job_id text,
      created_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (owner_id, name)
    )`;
    tableReady = true;
  }
  return db;
}

function redisRecordKey(ownerId: string, name: string): string {
  return "studio:song:audio:" + intakeKey(ownerId, name);
}

const REDIS_INDEX = "studio:song:audio:index";

export function songStorageReady(env: Record<string, string | undefined> = process.env): boolean {
  return !!env.STUDIO_BUCKET;
}

export async function putSongObject(jobId: string, name: string, bytes: Buffer, contentType: string): Promise<string> {
  if (songStorageReady()) {
    await storage(workspaceFor(jobId)).saveNamed(name, bytes, contentType);
    return name;
  }
  memory().objects.set(key(jobId, name), Buffer.from(bytes));
  return name;
}

export async function getSongObject(jobId: string, name: string): Promise<Buffer | null> {
  if (songStorageReady()) {
    try {
      return await storage(workspaceFor(jobId)).read(name);
    } catch {
      return null;
    }
  }
  return memory().objects.get(key(jobId, name)) ?? null;
}

export async function deleteSongObject(jobId: string, name: string): Promise<void> {
  if (songStorageReady()) {
    try {
      await storage(workspaceFor(jobId)).delete(name);
    } catch {
      /* Missing objects are already gone. */
    }
    return;
  }
  memory().objects.delete(key(jobId, name));
}

export async function songObjectUrl(jobId: string, name: string): Promise<string | null> {
  if (!songStorageReady()) return null;
  try {
    return await storage(workspaceFor(jobId)).get(name);
  } catch {
    return null;
  }
}

async function saveIntakeRecord(record: IntakeRecord): Promise<void> {
  intake().records.set(intakeKey(record.ownerId, record.name), record);
  const pool = await sql();
  if (pool) {
    await pool`INSERT INTO studio_song_audio (owner_id, name, job_id, created_at)
      VALUES (${record.ownerId}, ${record.name}, ${record.jobId ?? null}, ${new Date(record.createdAt).toISOString()})
      ON CONFLICT (owner_id, name) DO UPDATE SET job_id = EXCLUDED.job_id, created_at = EXCLUDED.created_at`;
    return;
  }
  if (redisConfig()) {
    await redis(["SET", redisRecordKey(record.ownerId, record.name), JSON.stringify(record), "EX", 7200]);
    await redis(["SADD", REDIS_INDEX, intakeKey(record.ownerId, record.name)]);
  }
}

async function loadIntakeRecord(ownerId: string, name: string): Promise<IntakeRecord | null> {
  const cached = intake().records.get(intakeKey(ownerId, name));
  if (cached) return cached;
  const pool = await sql();
  if (pool) {
    const [row] = await pool`SELECT owner_id, name, job_id, created_at FROM studio_song_audio WHERE owner_id=${ownerId} AND name=${name}`;
    if (!row) return null;
    const record: IntakeRecord = {
      ownerId: String(row.owner_id),
      name: String(row.name),
      jobId: row.job_id ? String(row.job_id) : undefined,
      createdAt: new Date(String(row.created_at)).getTime(),
    };
    intake().records.set(intakeKey(ownerId, name), record);
    return record;
  }
  if (redisConfig()) {
    const raw = await redis(["GET", redisRecordKey(ownerId, name)]);
    if (typeof raw !== "string") return null;
    const record = JSON.parse(raw) as IntakeRecord;
    intake().records.set(intakeKey(ownerId, name), record);
    return record;
  }
  return null;
}

async function listIntakeRecords(): Promise<IntakeRecord[]> {
  const pool = await sql();
  if (pool) {
    const rows = await pool`SELECT owner_id, name, job_id, created_at FROM studio_song_audio`;
    return rows.map((row) => ({
      ownerId: String(row.owner_id),
      name: String(row.name),
      jobId: row.job_id ? String(row.job_id) : undefined,
      createdAt: new Date(String(row.created_at)).getTime(),
    }));
  }
  if (redisConfig()) {
    const members = await redis(["SMEMBERS", REDIS_INDEX]);
    const keys = Array.isArray(members) ? members.filter((item): item is string => typeof item === "string") : [];
    const records: IntakeRecord[] = [];
    for (const member of keys) {
      const split = member.indexOf("/");
      if (split <= 0) continue;
      const record = await loadIntakeRecord(member.slice(0, split), member.slice(split + 1));
      if (record) records.push(record);
    }
    return records;
  }
  return [...intake().records.values()];
}

async function forgetIntakeRecord(ownerId: string, name: string): Promise<void> {
  intake().records.delete(intakeKey(ownerId, name));
  const pool = await sql();
  if (pool) {
    await pool`DELETE FROM studio_song_audio WHERE owner_id=${ownerId} AND name=${name}`;
    return;
  }
  if (redisConfig()) {
    await redis(["DEL", redisRecordKey(ownerId, name)]);
    await redis(["SREM", REDIS_INDEX, intakeKey(ownerId, name)]);
  }
}

export async function rememberSongIntake(ownerId: string, name: string, jobId?: string): Promise<void> {
  await saveIntakeRecord({
    ownerId,
    name,
    jobId,
    createdAt: Date.now(),
  });
}

export async function putSongIntake(
  ownerId: string,
  name: string,
  bytes: Buffer,
  contentType: string,
  jobId?: string,
): Promise<void> {
  await rememberSongIntake(ownerId, name, jobId);
  if (songStorageReady()) {
    await storage(songAudioWorkspace(ownerId)).saveNamed(name, bytes, contentType);
    return;
  }
  intake().bytes.set(intakeKey(ownerId, name), Buffer.from(bytes));
}

export async function ownsSongIntake(ownerId: string, name: string, jobId?: string): Promise<boolean> {
  const record = await loadIntakeRecord(ownerId, name);
  if (!record || record.ownerId !== ownerId) return false;
  if (jobId && record.jobId && record.jobId !== jobId) return false;
  return true;
}

export async function ownsSongIntakeJob(ownerId: string, jobId: string, name?: string): Promise<boolean> {
  const records = await listIntakeRecords();
  return records.some((record) => record.ownerId === ownerId && record.jobId === jobId && (!name || record.name === name));
}

export async function readSongIntake(ownerId: string, name: string): Promise<Buffer | null> {
  if (!(await ownsSongIntake(ownerId, name))) return null;
  if (songStorageReady()) {
    try {
      return await storage(songAudioWorkspace(ownerId)).read(name);
    } catch {
      return null;
    }
  }
  return intake().bytes.get(intakeKey(ownerId, name)) ?? null;
}

export async function deleteSongIntake(ownerId: string, name: string): Promise<void> {
  await forgetIntakeRecord(ownerId, name);
  intake().bytes.delete(intakeKey(ownerId, name));
  if (!songStorageReady()) return;
  try {
    await storage(songAudioWorkspace(ownerId)).delete(name);
  } catch {
    /* Missing objects are already gone. */
  }
}

export async function songIntakeUrl(ownerId: string, name: string): Promise<string | null> {
  if (!songStorageReady() || !(await ownsSongIntake(ownerId, name))) return null;
  try {
    return await storage(songAudioWorkspace(ownerId)).get(name);
  } catch {
    return null;
  }
}

export async function sweepExpiredSongAudio(now = Date.now(), ttlMs = SONG_AUDIO_TTL_MS): Promise<number> {
  let removed = 0;
  for (const record of await listIntakeRecords()) {
    if (now - record.createdAt < ttlMs) continue;
    await deleteSongIntake(record.ownerId, record.name);
    removed += 1;
  }
  return removed;
}
