import type { SongJob } from "./song-video";

interface Store {
  jobs: Map<string, SongJob>;
}

const globalStore = globalThis as typeof globalThis & { __studioSongJobs?: Store };

function store(): Store {
  if (!globalStore.__studioSongJobs) globalStore.__studioSongJobs = { jobs: new Map() };
  return globalStore.__studioSongJobs;
}

export function saveSongJob(job: SongJob): SongJob {
  store().jobs.set(job.id, job);
  return job;
}

export function getSongJob(id: string): SongJob | null {
  return store().jobs.get(id) ?? null;
}

export function listSongJobs(): SongJob[] {
  return [...store().jobs.values()]
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
    .slice(0, 24);
}
