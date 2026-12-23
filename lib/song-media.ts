import { storage } from "./media";

interface MemoryMedia {
  objects: Map<string, Buffer>;
}

const globalMedia = globalThis as typeof globalThis & { __studioSongMedia?: MemoryMedia };

function memory(): MemoryMedia {
  if (!globalMedia.__studioSongMedia) globalMedia.__studioSongMedia = { objects: new Map() };
  return globalMedia.__studioSongMedia;
}

function workspaceFor(jobId: string): string {
  return "song:" + jobId;
}

function key(jobId: string, name: string): string {
  return jobId + "/" + name;
}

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

export async function songObjectUrl(jobId: string, name: string): Promise<string | null> {
  if (!songStorageReady()) return null;
  try {
    return await storage(workspaceFor(jobId)).get(name);
  } catch {
    return null;
  }
}
