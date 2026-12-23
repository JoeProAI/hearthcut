import assert from "node:assert/strict";
import test from "node:test";
import { fetchSunoAudio, SUNO_LOCKED_MESSAGE } from "../lib/song-audio";
import { INLINE_AUDIO_LIMIT, STORAGE_UPLOAD_FAILED, shouldInlineAudio, storeSongAudio } from "../lib/song-upload";
import { isStudioSongSearch, shouldReplaceStudioHistory, studioHref, studioViewFromLocation } from "../lib/studio-history";

test("small songs stay inline and skip the R2 PUT", async () => {
  assert.equal(shouldInlineAudio(INLINE_AUDIO_LIMIT), true);
  assert.equal(shouldInlineAudio(INLINE_AUDIO_LIMIT + 1), false);
  let calls = 0;
  const stored = await storeSongAudio(new Blob([new Uint8Array(64)]), "clip.wav", (async () => {
    calls += 1;
    throw new Error("upload should not run for small files");
  }) as typeof fetch);
  assert.equal(stored, null);
  assert.equal(calls, 0);
});

test("large song R2 PUT network errors become a clear storage message", async () => {
  const blob = new Blob([new Uint8Array(INLINE_AUDIO_LIMIT + 8)]);
  await assert.rejects(
    () =>
      storeSongAudio(blob, "long.mp3", (async (input) => {
        if (String(input) === "/api/song/upload") {
          return new Response(JSON.stringify({ mode: "r2", url: "https://r2.example/put", name: "a.mp3", workspace: "song-intake" }), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        }
        throw new TypeError("Failed to fetch");
      }) as typeof fetch),
    (error: unknown) => error instanceof Error && error.message === STORAGE_UPLOAD_FAILED,
  );
});

test("studio history keeps song mode on the query string and home without it", () => {
  assert.equal(studioHref("/", "", true), "/?song=1");
  assert.equal(studioHref("/", "?song=1", false), "/");
  assert.equal(studioHref("/", "?music=1&song=1", false), "/?music=1");
  assert.equal(isStudioSongSearch("?song=1"), true);
  assert.equal(studioViewFromLocation("?song=1", null), "song");
  assert.equal(studioViewFromLocation("/", { studioView: "home" }), "home");
  assert.equal(studioViewFromLocation("/", { studioView: "editor" }), "editor");
  assert.equal(shouldReplaceStudioHistory("push", "/", "/", "home", "editor"), false);
  assert.equal(shouldReplaceStudioHistory("push", "/", "/", "editor", "editor"), true);
  assert.equal(shouldReplaceStudioHistory("push", "/", "/?song=1", "editor", "song"), false);
  assert.equal(shouldReplaceStudioHistory("replace", "/", "/", "home", "home"), true);
});

test("locked Suno downloads tell the user to upload the file instead", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = (async () => new Response("MissingKey", { status: 403 })) as typeof fetch;
  try {
    await assert.rejects(() => fetchSunoAudio("https://cdn1.suno.ai/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.mp3"), (error: unknown) => {
      return error instanceof Error && error.message === SUNO_LOCKED_MESSAGE;
    });
  } finally {
    globalThis.fetch = original;
  }
});
