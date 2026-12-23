export type StudioView = "home" | "song" | "editor";

export function studioSearchParams(search: string): URLSearchParams {
  return new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
}

export function isStudioSongSearch(search: string): boolean {
  return studioSearchParams(search).get("song") === "1";
}

export function studioHref(pathname: string, search: string, song: boolean, hash = ""): string {
  const params = studioSearchParams(search);
  if (song) params.set("song", "1");
  else params.delete("song");
  const query = params.toString();
  const path = pathname || "/";
  return `${path}${query ? `?${query}` : ""}${hash}`;
}

export function studioViewFromLocation(search: string, state: unknown): StudioView {
  if (isStudioSongSearch(search)) return "song";
  if (state && typeof state === "object" && "studioView" in state) {
    const view = (state as { studioView?: unknown }).studioView;
    if (view === "editor" || view === "song" || view === "home") return view;
  }
  const params = studioSearchParams(search);
  if (params.get("music") === "1" || params.get("editor") === "1" || params.has("checkout")) return "editor";
  return "home";
}

export function shouldReplaceStudioHistory(
  mode: "push" | "replace",
  currentHref: string,
  nextHref: string,
  currentView: StudioView,
  nextView: StudioView,
): boolean {
  if (mode === "replace") return true;
  return currentHref === nextHref && currentView === nextView;
}
