export const INLINE_AUDIO_LIMIT = 3 * 1024 * 1024;

export const STORAGE_UPLOAD_FAILED =
  "Studio storage upload failed. Retry the upload, or use a smaller file under 3 MB.";

export const SUNO_LOCKED_MESSAGE =
  "Suno now locks direct audio downloads on most tracks, so download the MP3/WAV from Suno and drop it into the uploader above.";

export function audioExt(filename: string): "wav" | "m4a" | "mp3" {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".wav")) return "wav";
  if (lower.endsWith(".m4a")) return "m4a";
  return "mp3";
}

export function shouldInlineAudio(size: number): boolean {
  return size > 0 && size <= INLINE_AUDIO_LIMIT;
}

export async function storeSongAudio(
  blob: Blob,
  filename: string,
  fetcher: typeof fetch = fetch,
): Promise<{ audioName: string; audioWorkspace: string } | null> {
  if (shouldInlineAudio(blob.size)) return null;
  try {
    const slot = await fetcher("/api/song/upload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ext: audioExt(filename), size: blob.size }),
    });
    const body = (await slot.json().catch(() => ({}))) as {
      mode?: unknown;
      url?: unknown;
      name?: unknown;
      workspace?: unknown;
      error?: unknown;
    };
    if (!slot.ok) {
      throw new Error(typeof body.error === "string" && body.error ? body.error : STORAGE_UPLOAD_FAILED);
    }
    if (body.mode !== "r2" || typeof body.url !== "string") return null;
    const put = await fetcher(body.url, {
      method: "PUT",
      headers: { "If-None-Match": "*", "Content-Type": blob.type || "application/octet-stream" },
      body: blob,
    });
    if (!put.ok) throw new Error(STORAGE_UPLOAD_FAILED);
    if (typeof body.name !== "string" || typeof body.workspace !== "string") {
      throw new Error(STORAGE_UPLOAD_FAILED);
    }
    return { audioName: body.name, audioWorkspace: body.workspace };
  } catch (error) {
    if (error instanceof TypeError) throw new Error(STORAGE_UPLOAD_FAILED);
    if (error instanceof Error && error.message) throw error;
    throw new Error(STORAGE_UPLOAD_FAILED);
  }
}
