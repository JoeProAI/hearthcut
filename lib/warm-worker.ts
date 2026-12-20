import {
  assertLaunchAllowed,
  createDaytonaRunnerClient,
  runSpotJob,
  type RunnerClient,
  type RunnerSandbox,
} from "./daytona-runner";

type Job = Omit<Parameters<typeof runSpotJob>[0], "client" | "handoff">;
type Lease = { client: RunnerClient; box: RunnerSandbox; born: number };
type Slot = { lease: Lease; take: () => void };
const idle = new Map<string, Slot>();

// Reuse is opportunistic within one function instance. No cross-account pool.
// The releasing request owns the idle timer and pays for its idle time.
export async function runStudioJob(
  workspace: string,
  job: Job,
  idleMs: number,
  connect: () => Promise<RunnerClient> = createDaytonaRunnerClient,
) {
  assertLaunchAllowed(job);
  const key = JSON.stringify([workspace, job.spec.image, job.spec.resources, job.spec.labels.app]);
  const wait = Math.min(Math.max(idleMs, 0), 15000);
  const slot = wait > 0 ? idle.get(key) : undefined;
  const fits = (born: number) => Date.now() - born + (job.runtimeSec + 150) * 1000 < 900000;
  const reuse = slot && fits(slot.lease.born) ? slot : undefined;
  reuse?.take();
  const born = reuse?.lease.born ?? Date.now();
  const client = reuse?.lease.client ?? (await connect());

  let transferred = false;
  try {
    const result = await runSpotJob({
      ...job,
      client: {
        async create(spec) {
          return reuse?.lease.box ?? client.create(spec);
        },
        async close() {},
      },
      async handoff(box) {
        if (box && wait > 0 && !idle.has(key) && fits(born)) {
          // Never advertise the sandbox until the previous job and signed URLs are gone.
          const clean = await box.exec(`python3 -c "import shutil; shutil.rmtree('hearthcut')"`, ".", 15);
          if (clean.exitCode === 0 && !idle.has(key)) {
            const lease = { client, box, born };
            await new Promise<void>((resolve) => {
              const timer = setTimeout(() => {
                idle.delete(key);
                resolve();
              }, wait);
              idle.set(key, {
                lease,
                take() {
                  clearTimeout(timer);
                  idle.delete(key);
                  transferred = true;
                  resolve();
                },
              });
            });
          }
        }
        return transferred;
      },
    });
    return { result, reused: !!reuse };
  } finally {
    if (!transferred) await client.close();
  }
}
