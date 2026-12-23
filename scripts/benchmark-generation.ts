import { readFile } from "node:fs/promises";
import { GPU_CLASSES } from "../lib/models";
import { gpuMicros } from "../lib/pilot";
import { runStudioJob } from "../lib/warm-worker";
import { serverCreditCap } from "../lib/cap";

async function main() {
  const env = process.env;
  const required = [
    "DAYTONA_API_KEY",
    "DAYTONA_WEIGHT_VOLUME_ID",
    "STUDIO_COMFY_IMAGE",
    "HEARTHCUT_GPU_IMAGE",
  ];
  const missing = required.filter((k) => !env[k]);
  if (missing.length) throw Error("Missing " + missing.join(", "));
  if (process.argv[2] !== "--run") throw Error("Pass --run for two billable spot jobs.");
  const gpu = GPU_CLASSES.find((g) => g.id === "rtx-pro-6000")!;
  // Use the normal worker and validate its output inside the sandbox, without publishing media.
  const worker = await readFile("worker/shot.py", "utf8");
  const marker = 'if __name__ == "__main__":';
  if (!worker.includes(marker)) throw Error("Worker entry point changed");
  const workerSource = worker.replace(
    marker,
    `
def put(url, path):
    if url == "checkpoint":
        return
    data = json.loads(subprocess.check_output(["ffprobe","-v","error","-select_streams","v:0","-show_entries","stream=width,height:format=duration","-of","json",str(path)]))
    stream = data["streams"][0]
    if min(stream["width"],stream["height"]) < 512:
        raise RuntimeError("Small output")
    if url == "video" and (stream["width"] != 1280 or stream["height"] != 720 or abs(float(data["format"]["duration"])-5) > .15):
        raise RuntimeError("Wrong video format")

` + marker,
  );
  for (const still of [true, false]) {
    const action = still ? "TextImage" : "TextVideo",
      seconds = still ? 1 : 5,
      runtimeSec = still ? 300 : 240;
    const start = Date.now();
    const { result } = await runStudioJob(
      "operator-benchmark",
      {
        workerSource,
        jobJson: JSON.stringify({
          action,
          seconds,
          hd: false,
          inputs: [],
          prompt: "A blue sailboat crossing a sunlit bay, wide shot",
          mark: false,
          resume: null,
          save: "checkpoint",
          put: still ? "image" : "video",
        }),
        runtimeSec,
        costUsd: gpuMicros(runtimeSec) / 1e6,
        creditCapUsd: serverCreditCap(),
        videoDurationSec: seconds,
        spec: {
          image: still ? env.STUDIO_COMFY_IMAGE! : env.HEARTHCUT_GPU_IMAGE!,
          spot: true,
          autoStopInterval: 15,
          ttlMinutes: 15,
          autoDeleteInterval: 0,
          ephemeral: true,
          public: false,
          language: "python",
          labels: { app: "studio", purpose: "benchmark" },
          envVars: {},
          resources: {
            gpu: 1,
            gpuType: gpu.daytonaGpuType,
            cpu: gpu.cpu,
            memoryGiB: gpu.memoryGiB,
            diskGiB: gpu.diskGiB,
          },
        },
      },
      0,
    );
    if (!(result.workerResult as { complete?: boolean } | null)?.complete) throw Error("No verified result");
    const elapsedMs = Date.now() - start;
    console.log(
      JSON.stringify({
        action,
        elapsedMs,
        sandbox: result.sandboxId,
        estimatedUsd: gpuMicros(Math.ceil(elapsedMs / 1000)) / 1e6,
      }),
    );
  }
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
