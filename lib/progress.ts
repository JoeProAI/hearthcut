export type SavedRender = { id: string; action: string; created: string; stage: string; error?: string; url?: string };
export async function waitForRender(result: { jobId?: string; urls?: string[] }, say: (msg: string) => void) {
  if (!result.jobId) return result;
  window.dispatchEvent(new Event("studio-render"));
  say("Rendering in the background. Your file will appear in My renders.");
  for (let i = 0; i < 240; i++) {
    await new Promise((resolve) => setTimeout(resolve, 5000));
    const response = await fetch("/api/renders?id=" + encodeURIComponent(result.jobId), {
      cache: "no-store",
    });
    if (!response.ok) break;
    const job: SavedRender = (await response.json()).renders[0];
    if (!job) break;
    if (job.stage === "Failed") throw Error(job.error || "Render failed. Check your returned credits.");
    if (job.url) {
      window.dispatchEvent(new Event("studio-render"));
      say("");
      return { urls: [job.url] };
    }
  }
  throw Error("Check My renders before submitting again.");
}
