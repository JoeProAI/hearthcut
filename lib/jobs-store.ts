import type { JobRecord } from "./types";

interface Store {
  jobs: Map<string, JobRecord>;
}

const globalStore = globalThis as typeof globalThis & { __hearthcutJobs?: Store };

function store(): Store {
  if (!globalStore.__hearthcutJobs) globalStore.__hearthcutJobs = { jobs: new Map() };
  return globalStore.__hearthcutJobs;
}

export function saveJob(job: JobRecord): JobRecord {
  store().jobs.set(job.id, job);
  return job;
}

export function getJob(id: string): JobRecord | null {
  return store().jobs.get(id) ?? null;
}

export function listJobs(): JobRecord[] {
  return [...store().jobs.values()]
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
    .slice(0, 24);
}
