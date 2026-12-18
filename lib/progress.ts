// The ephemeral channel carries stage names only. Never use it to authorize a result.
export async function watchStages(topic: string, say: (message: string) => void) {
  const { createClient } = await import("@supabase/supabase-js");
  const response = await fetch("/api/session");
  const { progress } = await response.json();
  if (!progress) return () => {};
  const client = createClient(progress.url, progress.anon, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const channel = client
    .channel(topic)
    .on("broadcast", { event: "stage" }, ({ payload }) => {
      if (["Preparing shot", "Running model", "Finishing pass", "Saving clip"].includes(payload?.stage))
        say(payload.stage + "…");
    })
    .subscribe();
  return () => {
    void client.removeChannel(channel);
  };
}
