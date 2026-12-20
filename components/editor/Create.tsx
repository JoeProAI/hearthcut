"use client";
import { useEffect, useState } from "react";
import { Download, Pause, Play, CheckCircle2 } from "lucide-react";
import type { EditorController } from "./use-editor";
import { waitForRender } from "@/lib/progress";
import { generationCost } from "@/lib/generation";

const free = [
  "Six Takes previews",
  "Moment Finder",
  "Trim and split",
  "Captions",
  "Reaction GIFs",
  "PNG covers",
  "MP4 downloads",
  "WebM downloads",
];
export function FreeStrip() {
  const [paused, pause] = useState(false);
  return (
    <aside className="freeStrip" aria-label="Free tools without an account">
      <strong>
        <CheckCircle2 size={16} /> Free now
      </strong>
      <div className="freeWindow" tabIndex={0} aria-label="Free features">
        <div
          className="freeBelt"
          style={{ animationPlayState: paused ? "paused" : undefined }}
        >
          {[0, 1].map((i) => (
            <ul key={i} aria-hidden={!!i}>
              {free.map((name) => (
                <li key={name}>{name}</li>
              ))}
            </ul>
          ))}
        </div>
      </div>
      <button
        aria-label={paused ? "Resume free features" : "Pause free features"}
        onClick={() => pause(!paused)}
      >
        {paused ? <Play size={14} /> : <Pause size={14} />}
      </button>
    </aside>
  );
}

async function post(path: string, body: object) {
  const res = await fetch("/api/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    redirect: "error",
  });
  const data = await res.json();
  if (!res.ok)
    throw Error(
      data.error || "Request interrupted. Check your balance before retrying.",
    );
  return data;
}
export type Mode = "edit" | "video" | "image";
export function Create({
  mode,
  api,
  info,
  lock,
  busy,
  edit,
  animate,
  reference,
  setReference,
}: {
  mode: "image" | "video";
  api: EditorController;
  info: {
    enabled: boolean;
    signedIn: boolean;
    owner: boolean;
    createImage: boolean;
    createVideo: boolean;
  };
  lock: (b: boolean) => void;
  busy: boolean;
  edit: (file: File) => void;
  animate: (file: File) => void;
  reference: File | null;
  setReference: (f: File | null) => void;
}) {
  const [prompt, describe] = useState(""),
    [paid, pay] = useState(false),
    [error, say] = useState("");
  const [result, setResult] = useState<{ file: File; url: string } | null>(
    null,
  );
  const still = mode === "image",
    action = still ? "TextImage" : reference ? "ImageVideo" : "TextVideo";
  const cost = generationCost[action],
    available = still ? info.createImage : info.createVideo;
  const owner = info.owner && info.signedIn;
  const starter = api.creditView?.starterCredits ?? 0,
    balance = api.creditView?.credits ?? 0;
  const expected = owner || !paid ? 0 : cost;
  const enough = owner || (paid ? balance : starter) >= cost;
  useEffect(
    () => () => {
      if (result) URL.revokeObjectURL(result.url);
    },
    [result],
  );
  async function submit() {
    if (busy || !prompt.trim() || !available || !enough || !info.signedIn)
      return;
    lock(true);
    say("");
    try {
      const sources = [];
      if (reference && !still) {
        const ext = (
          {
            "image/jpeg": "jpg",
            "image/png": "png",
            "image/webp": "webp",
          } as Record<string, string>
        )[reference.type];
        if (!ext || reference.size > 10 * 1024 * 1024)
          throw Error("Choose a JPG, PNG or WebP of up to 10 MB.");
        const entry = await post("media", { size: reference.size, ext });
        if (
          !(
            await fetch(entry.url, {
              method: "PUT",
              headers: { "If-None-Match": "*" },
              body: reference,
            })
          ).ok
        )
          throw Error("Image upload failed.");
        sources.push({ name: entry.name, start: 0, end: 1 });
      }
      const data = await waitForRender(await post("shot", {
        action,
        hd: false,
        seconds: still ? 1 : 5,
        comfy: still,
        prompt: prompt.trim(),
        sources,
        expected,
        ownerQuote: owner,
        cap: api.activeCap,
      }),say);
      if(!data.urls?.length)throw Error("Render did not return a file.");
      const res = await fetch(data.urls[0]);
      if (!res.ok)
        throw Error(
          "Render finished but download failed. Check your balance before retrying.",
        );
      const file = new File(
        [await res.blob()],
        still ? "Studio.png" : "Studio.mp4",
        { type: still ? "image/png" : "video/mp4" },
      );
      setResult({ file, url: URL.createObjectURL(file) });
    } catch (e) {
      say(
        e instanceof Error ? e.message : "Check your balance before retrying.",
      );
    } finally {
      await api.refreshCredits();
      lock(false);
    }
  }
  return (
    <section className="creation">
      <div>
        <div className="eyebrow">
          {still
            ? "ComfyUI · SDXL · 1024 × 1024"
            : "LTX 2.5 · 5 seconds · 720p"}
        </div>
        <h1>{still ? "Create an image" : "Create a video"}</h1>
        <label>
          Describe {still ? "your picture" : "the scene and motion"}
          <textarea
            value={prompt}
            onChange={(e) => describe(e.target.value)}
            disabled={busy}
            maxLength={2000}
            placeholder={
              still
                ? "An orange surfboard on an empty beach at sunrise"
                : "A wave curls over a surfer as the camera glides alongside"
            }
          />
        </label>
        {!still &&
          (reference ? (
            <button disabled={busy} onClick={() => setReference(null)}>
              Remove starting image · {reference.name}
            </button>
          ) : (
            <label>
              Optional starting image · Up to 10 MB
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={busy}
                onChange={(e) => setReference(e.target.files?.[0] ?? null)}
              />
            </label>
          ))}
      </div>
      <div className="renderQuote">
        {result && (
          <div className="created">
            {still ? (
              <img alt="Generated image" src={result.url} />
            ) : (
              <video controls src={result.url} />
            )}
            <a download={result.file.name} href={result.url}>
              <Download size={16} />
              Download {still ? "PNG" : "MP4"}
            </a>
            <button
              disabled={busy}
              onClick={() => (still ? animate(result.file) : edit(result.file))}
            >
              {still
                ? "Animate this image · 2 credits"
                : "Edit in Six Takes · Free"}
            </button>
          </div>
        )}
        <h2>
          {owner
            ? "Owner access · 0 credits"
            : cost + " credit" + (still ? "" : "s") + " per " + mode}
        </h2>
        {!info.signedIn ? (
          <p>
            Your first sign in gives you 10 starter credits. That covers 5
            videos or 10 images. No card or API key needed.
          </p>
        ) : (
          !owner && (
            <label>
              Use credits from
              <select
                value={paid ? "paid" : "starter"}
                disabled={busy}
                onChange={(e) => pay(e.target.value === "paid")}
              >
                <option value="starter">Starter · {starter} left</option>
                <option value="paid">Paid · {balance} left</option>
              </select>
              {enough ? (
                <small>
                  {(paid ? balance : starter) - cost} credits left after this
                  render.
                </small>
              ) : (
                <small>Insufficient credits. No automatic charges.</small>
              )}
            </label>
          )
        )}
        {!available ? (
          <p role="status">
            Generation is off in this preview. Try free editing while you wait.
          </p>
        ) : !info.signedIn ? (
          <button className="renderNow" onClick={()=>window.dispatchEvent(new Event("studio-sign-in"))}>Sign in for starter credits</button>
        ) : (
          <button
            className="renderNow"
            disabled={busy || !enough || !prompt.trim()}
            onClick={submit}
          >
            {busy
              ? "Rendering… Keep this tab open"
              : owner
                ? "Generate · Owner access"
                : "Generate · " +
                  cost +
                  (paid ? " paid" : " starter") +
                  " credit" +
                  (still ? "" : "s")}
          </button>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
    </section>
  );
}
