"use client";
import Image from "next/image";
import { Repeat2, MoveRight, Blend, Waves, Maximize2, Zap, Ticket, Clapperboard } from "lucide-react";
import { useEffect, useState, useRef } from "react";
import { QuickTakes } from "./QuickTakes";
import { metaClient, router, personalMuse, rejection } from "@/lib/openrouter";
import { Download, Film, ImagePlus, ChevronRight, Scissors, ArrowLeft } from "lucide-react";
import { waitForRender } from "@/lib/progress";
import { inspectVideo, museQuote, ratios, sizes } from "@/lib/muse";
import { shots, shotQuote, type Shot } from "@/lib/shots";
import type { EditorController } from "./use-editor";

async function post(path: string, data: object) {
  const r = await fetch("/api/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
    redirect: "error",
  });
  const result = await r.json();
  if (!r.ok) throw Error(result.error || "Request failed.");
  return result;
}
async function upload(file: Blob, name: string, read = false) {
  const ext = name
    .toLowerCase()
    .split(".")
    .pop()
    ?.replace(/^jpeg$/, "jpg");
  const entry = await post("media", { size: file.size, ext });
  if (!(await fetch(entry.url, { method: "PUT", headers: { "If-None-Match": "*" }, body: file })).ok)
    throw Error("Upload failed.");
  return (read ? entry.read : entry.name) as string;
}
type Ref = { file: File; kind: "images" | "videos" | "audios" | "previous"; seconds: number };
function asData(file: File) {
  return new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(Error("Could not read reference."));
    r.readAsDataURL(file);
  });
}
export function ShotPanel({
  api,
  open,
  active,
  initialMode,
  initialPrompt = "",
  personalKey = false,
}: {
  initialPrompt?: string;
  personalKey?: boolean;
  initialMode?: "video" | "image" | "ltx";
  active: boolean;
  api: EditorController;
  open: (panel: number) => void;
}) {
  const [meta, setMeta] = useState(true);
  const [start, home] = useState(!initialMode),
    [hasKey, present] = useState(false);
  const secret = useRef<HTMLInputElement>(null),
    pending = useRef<AbortController | null>(null),
    results = useRef<string[]>([]);
  function clear() {
    pending.current?.abort();
    if (secret.current) secret.current.value = "";
    present(false);
  }
  function release() {
    results.current.forEach((url) => URL.revokeObjectURL(url));
    results.current = [];
  }
  useEffect(() => {
    const reset = (event: Event) => {
      clear();
      release();
      show([]);
      say("");
      pro(true);
      if (event.type === "pagehide" || (event as CustomEvent).detail?.logout) {
        attach([]);
        describe("");
      }
    };
    window.addEventListener("studio-auth", reset);
    window.addEventListener("pagehide", reset);
    return () => {
      window.removeEventListener("studio-auth", reset);
      window.removeEventListener("pagehide", reset);
      pending.current?.abort();
      release();
    };
  }, []);
  function select(value: string) {
    clear();
    if (value === "comfy") choose("RIFE");
    modeSet(value);
    home(false);
    length(5);
    say("");
    show([]);
    release();
    pro(config.hosted);
  }
  async function checkKey() {
    const controller = new AbortController();
    pending.current = controller;
    wait(true);
    try {
      const key = secret.current?.value.trim() || "";
      const r = await (meta ? metaClient(key, controller.signal) : router(key, controller.signal)).check();
      if (!controller.signal.aborted)
        say(
          r.ok
            ? provider + " accepted this key. No credits spent."
            : rejection(r.status).replace("OpenRouter", provider),
        );
    } catch {
      say("Could not verify your key.");
    } finally {
      wait(false);
    }
  }

  const [mode, modeSet] = useState<string>(initialMode ?? "ltx"),
    [action, choose] = useState<Shot>("Retake"),
    [prompt, describe] = useState(initialPrompt),
    [hd, quality] = useState(false),
    [seconds, length] = useState(5);
  const [paid, setPaid] = useState(false);
  const [config, configure] = useState<{
    refill: boolean;
    hosted: boolean;
    paidHosted?: boolean;
    crew: null | { image: boolean; video: boolean };
    enabled: boolean;
    owner: boolean;
    signedIn: boolean;
    shots: boolean;
    flashVsr: boolean;
    comfy: boolean;
    watermark: boolean | null;
  }>({
      refill: false,
      hosted: false,
      crew: null,
      enabled: false,
      owner: false,
      signedIn: false,
      shots: false,
      flashVsr: false,
      comfy: false,
      watermark: null,
    }),
    [hosted, pro] = useState(!personalKey),
    [refs, attach] = useState<Ref[]>([]),
    [count, quantity] = useState(1),
    [ratio, shape] = useState("16:9"),
    [size, resize] = useState(sizes[0]);
  const [message, say] = useState(""),
    [busy, wait] = useState(false),
    [urls, show] = useState<string[]>([]);
  useEffect(() => {
    if (!active && !busy) clear();
  }, [active, busy]);
  useEffect(() => {
    let version = 0;
    const refresh = () => {
      const current = ++version;
      setPaid(false);
      setMeta(true);
      configure((previous) => ({ ...previous, signedIn: false, owner: false, hosted: false }));
      fetch("/api/session", { cache: "no-store" })
        .then((r) => r.json())
        .then((data) => {
          if (current === version) { configure(data); if (!data.hosted) pro(false); else if (!personalKey) pro(true); }
        })
        .catch(() => {});
    };
    refresh();
    window.addEventListener("studio-auth", refresh);
    return () => {
      version++;
      window.removeEventListener("studio-auth", refresh);
    };
  }, [personalKey]);
  const index = api.videoClips.findIndex((c) => c.id === api.selectedId),
    target = api.videoClips[index],
    next = api.videoClips[index + 1];
  const comfy = mode === "comfy",
    local = mode === "ltx" || comfy,
    image = mode === "image",
    spec = shotQuote(action, hd),
    finish = local && spec.finish;
  const owner = config.owner && config.signedIn;
  const sampleReady = config.crew?.[image ? "image" : "video"];
  const provider = meta && !hosted ? "Meta" : "OpenRouter";
  const duration = target ? target.end - target.start : 0;
  const selected = refs.filter((r) => !image || r.kind === "images");
  const sampleEligible = !selected.length && (image ? count === 1 : seconds <= 5);
  const trial = !local && hosted && !owner && !!config.crew && (!config.paidHosted || (!!sampleReady && sampleEligible));
  const videos = selected.filter((r) => r.kind === "videos"),
    previous = selected.find((r) => r.kind === "previous");
  let quote: ReturnType<typeof museQuote> | undefined,
    invalid = "";
  try {
    if (!local) {
      quote = museQuote(
        image ? "image" : "video",
        image ? count : seconds,
        videos.map((v) => v.seconds),
        previous?.seconds,
      );
      if (
        selected.filter((r) => r.kind === "images").length > (image ? 10 : 20) ||
        selected.filter((r) => r.kind === "audios").length > 5
      )
        invalid = "Too many references.";
      if (previous && videos.length) invalid = "For an extension, remove other video references.";
      else if (hosted && config.enabled && !config.signedIn) invalid = "Sign in to check your Studio access.";
      else if (hosted && !config.hosted) invalid = "Studio generation unavailable.";
      else if (trial && !sampleReady) invalid = "Sample used. Choose a Meta or OpenRouter key to continue.";
      else if (trial && !sampleEligible)
        invalid = "Use text only for your sample. Choose a personal key for more.";
      else if (hosted && !owner && !trial && (!api.creditView || api.creditView.credits < quote.credits))
        invalid = "Muse uses paid credits. Welcome generations are separate.";
      else if (!hosted && !hasKey)
        invalid = meta ? "Enter a Meta developer key for Muse." : "Use an OpenRouter key starting with sk-or-.";
      else if (!hosted && selected.some((r) => r.kind !== "images") && !api.creditView)
        invalid = "Sign in to upload audio or video references.";
    } else if (comfy && !config.comfy) invalid = "ComfyUI is in preview. GPU rendering is off.";
    else if (action === "FlashVSR" && !config.flashVsr) invalid = "FlashVSR is unavailable.";
    else if (!target || !api.assetFor(target.assetId)?.url) invalid = "Select an imported shot.";
    else if (action === "Bridge" && (!next || !api.assetFor(next.assetId)?.url))
      invalid = "Select a shot with another clip after it.";
    else if ((finish || action === "Retake") && duration > 5.001)
      invalid = "Split this beat to five seconds or less.";
    else if (!owner && !api.creditView) invalid = "Sign in to check your balance.";
    else if (!owner && !paid && api.creditView!.starterCredits < spec.quote.credits)
      invalid = "Shot edits require separate credits. Your welcome generations are unchanged.";
    else if (!owner && paid && api.creditView!.credits < spec.quote.credits) invalid = "Not enough paid credits.";
    else if (!comfy && !config.shots) invalid = "Spot launches await approval.";
  } catch (e) {
    invalid = (e as Error).message;
  }
  async function add(files: File[], prior = false) {
    wait(true);
    say("");
    try {
      const added: Ref[] = [];
      for (const file of files) {
        const kind = prior
          ? "previous"
          : file.type.startsWith("video")
            ? "videos"
            : file.type.startsWith("audio")
              ? "audios"
              : "images";
        added.push({
          file,
          kind,
          seconds: kind === "previous" || kind === "videos" ? await inspectVideo(file) : 0,
        });
      }
      attach((old) => [...old.filter((r) => !prior || r.kind !== "previous"), ...added]);
    } catch {
      say("Use an unrotated 720p MP4 or MOV at 24 fps.");
    } finally {
      wait(false);
    }
  }
  async function run() {
    if (invalid || busy) return;
    const controller = new AbortController();
    pending.current = controller;
    release();
    wait(true);
    say("Preparing media…");
    show([]);
    try {
      let result;
      if (local) {
        const sources = await Promise.all(
          (action === "Bridge" ? [target, next] : [target]).map(async (c) => {
            const asset = api.assetFor(c.assetId)!;
            return {
              name: await upload(await (await fetch(asset.url!)).blob(), asset.name),
              start: c.inPoint,
              end: c.outPoint,
            };
          }),
        );
        say("Rendering on spot…");
        result = await waitForRender(await post("shot", {
            comfy,
            action,
            prompt,
            hd,
            seconds: finish ? duration : seconds,
            sources,
            cap: api.activeCap,
            expected: owner || free ? 0 : spec.quote.credits,
            ownerQuote: owner,
          }),say);
      } else {
        if (
          meta &&
          !hosted &&
          selected.filter((r) => r.kind === "images").reduce((n, r) => n + r.file.size, 0) > 3000000
        )
          throw Error("Use up to 3 MB of reference images combined with a Meta key.");
        const inputs: { images: string[]; videos: string[]; audios: string[]; previous?: string } = {
          images: [],
          videos: [],
          audios: [],
        };
        for (const ref of selected) {
          const name =
            !hosted && ref.kind === "images"
              ? await asData(ref.file)
              : await upload(ref.file, ref.file.name, !hosted);
          if (ref.kind === "previous") inputs.previous = name;
          else inputs[ref.kind].push(name);
        }
        controller.signal.throwIfAborted();
        const request = {
          kind: image ? ("image" as const) : ("video" as const),
          count: image ? count : seconds,
          prompt,
          ratio,
          size,
          ...inputs,
        };
        say("Submitting to " + provider + "…");
        if (!hosted) {
          const blobs = await personalMuse(secret.current!.value.trim(), request, controller.signal, say, meta);
          controller.signal.throwIfAborted();
          results.current = blobs.map((blob) => URL.createObjectURL(blob));
          result = { urls: results.current };
        } else {
          result = await post("muse", {
            ...request,
            hosted: true,
            units: quote?.units,
            sample: trial,
            credits: owner || trial ? 0 : quote?.credits,
          });
          if (!image) {
            const ticket = { id: result.id, signature: result.signature, job: result.job, hosted: true };
            for (let i = 0; i < 180 && !result.urls; i++) {
              say("OpenRouter · " + (result.status || "queued"));
              await new Promise((resolve) => setTimeout(resolve, 4000));
              controller.signal.throwIfAborted();
              result = await post("muse", ticket);
            }
          }
          controller.signal.throwIfAborted();
        }
      }
      if (!result.urls) throw Error("Timed out. Check your provider before retrying.");
      show(result.urls);
      if (!image) {
        const response = await fetch(result.urls[0]);
        if (!response.ok) throw Error("Use the result link to recover the clip.");
        const added = await api.addFiles(
          [new File([await response.blob()], (local ? action : "Muse") + ".mp4", { type: "video/mp4" })],
          local ? { target, insert: action === "Extend" || action === "Bridge", compare: finish } : undefined,
        );
        if (!added) throw Error("Download the result to view it in another player.");
        if (!local) api.seek(api.videoClips.at(-1)?.end ?? 0, true);
      }
      say(image ? "Keyframes ready. Save one or animate it." : "Added to your timeline.");
    } catch (e) {
      say(
        controller.signal.aborted
          ? "Stopped waiting. Check your provider before resubmitting."
          : (e as Error).message,
      );
    } finally {
      wait(false);
      if (local || hosted) void api.refreshCredits();
      if (trial) {
        const fresh = await fetch("/api/session", { cache: "no-store" }).then(r => r.json()).catch(() => null);
        if (fresh) configure(fresh);
        if (!fresh?.paidHosted && !fresh?.crew?.[image ? "image" : "video"]) pro(false);
      }
    }
  }
  const free = !paid;
  const starter = api.creditView?.starterCredits ?? 0;
  const offer = owner ? (
    <a className="guide-link" href="/docs/credits" target="_blank" rel="noreferrer">
      Owner access · No Studio credits required
    </a>
  ) : (
    <button className="launch-badge" onClick={() => api.setCreditsOpen(true)}>
      <Ticket size={17} />
      <span>
        <b>Free Launch Crew</b> {config.watermark === false ? "(Early Access · No Watermark)" : "(Early Access)"}
        <small>
          {api.creditView ? starter + " edit credits left. " : "Sign in to check your balance. "}
          {config.watermark === false
            ? "Free exports stay clean during early testing."
            : config.watermark
              ? "Free GPU shots carry a watermark."
              : ""}
          {config.refill ? " Starter balances below 2 refill to 2 daily at midnight UTC." : ""}
        </small>
      </span>
    </button>
  );
  if (start)
    return (
      <section className="shots first">
        <header className="lab-title">
          <h2>Create</h2>
          <a className="guide-link" href="/docs" target="_blank" rel="noreferrer">
            How to use Studio ↗
          </a>
        </header>
        <QuickTakes api={api} />
        <div className="paths">
          <button onClick={() => api.setCreditsOpen(true)}>
            <Ticket />
            <span>
              {owner ? "Owner access" : "What’s free?"}
              <small>
                {owner ? "Studio covers your renders" : "Free editing · 10 images and 2 videos on verification"}
              </small>
            </span>
            <ChevronRight />
          </button>
          <button onClick={() => select("video")}>
            <Film />
            <span>
              Generate a video
              <small>
                {!config.hosted ? "Muse Video 2 · Personal key required" : owner ? "Muse Video 2 · Owner access" : "Muse Video 2 · 1 Studio credit per billed second"}
              </small>
            </span>
            <ChevronRight />
          </button>
          <button onClick={() => select("image")}>
            <ImagePlus />
            <span>
              Create a keyframe
              <small>{!config.hosted ? "Muse Image 2 · Personal key required" : owner ? "Muse Image 2 · Owner access" : "Muse Image 2 · 1 Studio credit per request of up to 5 images"}</small>
            </span>
            <ChevronRight />
          </button>
          <button
            disabled={!api.videoClips.length || !!api.busy}
            onClick={async () => {
              say("");
              const done = await api.exportGif({ seconds: 3, top: "", bottom: "" });
              say(done ? "GIF saved." : "Could not save the loop. Check your clip.");
            }}
          >
            <Download />
            <span>
              {api.busy === "export" ? Math.round(api.exportProgress * 100) + "%" : "Save a reaction GIF"}
              <small>3 second loop · Free</small>
            </span>
            <ChevronRight />
          </button>
          {message && <small role="status">{message}</small>}
          <button onClick={() => select("ltx")}>
            <Clapperboard />
            <span>
              Improve a shot
              <small>
                {owner ? "Smooth or extend · Owner access" : "Shot edits · From 1 credit"}
              </small>
            </span>
            <ChevronRight />
          </button>
          <button onClick={() => open(4)}>
            <Scissors />
            <span>
              Edit a loop<small>Captions, timing and export · Free</small>
            </span>
            <ChevronRight />
          </button>
          <button onClick={() => select("comfy")}>
            <Waves />
            <span>
              ComfyUI workflows
              <small>
                {config.comfy ? "Smooth or upscale · From 1 credit" : "Explore Smooth and Upscale · Preview"}
              </small>
            </span>
            <ChevronRight />
          </button>
        </div>
        {offer}
      </section>
    );
  return (
    <section className="shots">
      <header className="lab-title">
        <button
          className="backlab"
          disabled={busy}
          onClick={() => {
            clear();
            release();
            show([]);
            say("");
            home(true);
          }}
        >
          <ArrowLeft size={15} /> Shot lab
        </button>
        <span>{target ? "Shot " + String(index + 1).padStart(2, "0") : "New take"}</span>
      </header>{" "}
      <fieldset disabled={busy}>
        <a className="guide-link" href={local ? "/docs/shots" : "/docs/muse"} target="_blank" rel="noreferrer">
          {local ? "How to improve a shot" : "How to generate with Muse"} ↗
        </a>
        <div className="engine-row">
          <span>Model</span>
          <select
            aria-label="Engine"
            value={mode}
            onChange={(e) => {
              select(e.target.value);
            }}
          >
            <option value="ltx">Edit shot · LTX 2.5</option>
            <option value="comfy">ComfyUI workflows</option>
            <option value="video">Muse Video 2</option>
            <option value="image">Muse Image 2</option>
          </select>
        </div>
        {local ? (
          <>
            <div className="shot-actions">
              {shots.map((a, i) => {
                if (comfy && a !== "RIFE" && a !== "SeedVR2") return null;
                const Icon = [Repeat2, MoveRight, Blend, Waves, Maximize2, Zap][i];
                return (
                  <button
                    key={a}
                    disabled={a === "FlashVSR" && !config.flashVsr}
                    aria-pressed={action === a}
                    onClick={() => {
                      choose(a);
                      say("");
                    }}
                  >
                    <Icon size={20} />
                    {["Retake", "Extend", "Bridge", "Smooth", "Upscale", "FlashVSR"][i]}
                  </button>
                );
              })}
            </div>
            <small>
              {comfy
                ? action === "RIFE"
                  ? "Smooth motion · RIFE creates intermediate frames for 60 fps. Original audio stays in sync."
                  : "Restore detail · SeedVR2 targets 1440p. Compare the result at 3× before keeping it."
                : finish
                  ? (action === "RIFE" ? "RIFE 60 fps" : action === "SeedVR2" ? "SeedVR2 2×" : "FlashVSR") +
                    " · Compare details at 3×."
                  : action === "Retake"
                    ? "Replace this beat from its opening frame."
                    : action === "Extend"
                      ? "Continue from the final frame."
                      : "Join this shot to the next with a new beat."}
            </small>
            {comfy && (
              <details open>
                <summary>Workflow · Up to 5 seconds</summary>
                <small>
                  Trim → {action === "RIFE" ? "RIFE 60 fps" : "SeedVR2 1440p"} → Check frames → Restore audio → MP4
                </small>
                <a href="/benchmarks/originals/hearthcut_bench_60fps.mp4" target="_blank" rel="noreferrer">
                  Watch combined upscale and smooth benchmark ↗
                </a>
              </details>
            )}
          </>
        ) : (
          <>
            <label className="studio-source">
              Generation account
              <select
                aria-label="Generation account"
                value={hosted ? "studio" : meta ? "meta" : "router"}
                onChange={(e) => {
                  clear();
                  say("");
                  pro(e.target.value === "studio");
                  setMeta(e.target.value === "meta");
                }}
              >
                <option value="studio" disabled={!config.hosted}>{!config.hosted?"Studio · Unavailable":owner ? "Studio · Owner access" : trial ? "Launch Crew · Free sample" : "Studio · Paid Studio credits"}</option>
                <option value="meta">My Meta developer key</option>
                <option value="router">My OpenRouter key</option>
              </select>
            </label>
            {hosted ? (
              <div className="funding">
                {!config.hosted && (
                  <small role="status">
                    Studio generation is unavailable in this session. Choose a personal key above or try Six Takes
                    free.
                  </small>
                )}
                <strong>
                  {owner
                    ? "Owner access · 0 credits"
                    : image
                      ? trial ? "One free Muse Image 2 image" : "1 Studio credit per request of up to 5 images"
                      : trial ? "One free Muse Video 2 clip · 4 or 5 seconds" : "1 Studio credit per billed second"}
                </strong>
                <small>
                  {owner
                    ? "Studio covers this request through OpenRouter."
                    : trial ? "Text only through OpenRouter. No paid credits. Select a personal key for the full controls." : "Studio pays OpenRouter. This uses your paid Studio balance. Your free image and video allowances stay untouched."}
                </small>
                {config.enabled && !config.signedIn ? (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => window.dispatchEvent(new Event("studio-sign-in"))}
                  >
                    Sign in to Studio
                  </button>
                ) : (
                  !owner && !trial && (
                    <button type="button" className="btn btn-ghost" onClick={() => api.setCreditsOpen(true)}>
                      Buy credits
                    </button>
                  )
                )}
              </div>
            ) : (
              <>
                <input
                  key={provider}
                  type="password"
                  autoComplete="off"
                  aria-label={provider + " key"}
                  ref={secret}
                  spellCheck={false}
                  placeholder={meta ? "Meta developer key" : "OpenRouter key · sk-or-…"}
                  onChange={(e) => {
                    const value = e.target.value.trim();
                    present(
                      meta
                        ? /^[!-~]{12,512}$/.test(value) && !value.startsWith("sk-or-")
                        : /^sk-or-\S+$/.test(value),
                    );
                    say("");
                  }}
                />
                <div className="keys">
                  <a
                    href={meta ? "https://dev.meta.ai/" : "https://openrouter.ai/settings/keys"}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Get a {provider} key ↗
                  </a>
                  <button disabled={!hasKey} onClick={() => void checkKey()}>
                    Check key
                  </button>
                  <button
                    onClick={() => {
                      clear();
                      say("");
                    }}
                  >
                    Clear
                  </button>
                </div>
                <small>
                  {meta
                    ? "Studio relays this key to Meta for each request."
                    : "Your browser sends this key directly to OpenRouter."}{" "}
                  Key stays in memory until cleared or reloaded. {provider} bills you. Studio charges 0 credits.
                </small>
              </>
            )}
            <details open={selected.length > 0 || undefined}>
              <summary>References · Optional {selected.length || ""}</summary>
              <small>
                {image
                  ? "Use up to 10 images."
                  : "Audio and video use temporary Studio links. For an extension use one 720p clip at 24 fps."}
              </small>
              <label>
                Add references
                <input
                  type="file"
                  multiple
                  accept={
                    image
                      ? "image/jpeg,image/webp,image/png"
                      : "image/jpeg,image/webp,image/png,audio/mpeg,audio/wav,audio/mp4,video/mp4,video/quicktime"
                  }
                  onChange={(e) => {
                    void add(Array.from(e.target.files || []));
                    e.target.value = "";
                  }}
                />
              </label>
              {!image && (
                <label>
                  Continue a previous video
                  <input
                    type="file"
                    accept="video/mp4,video/quicktime"
                    onChange={(e) => {
                      void add(Array.from(e.target.files || []), true);
                      e.target.value = "";
                    }}
                  />
                </label>
              )}
              {selected.map((r, i) => (
                <button key={i} onClick={() => attach(refs.filter((f) => f !== r))}>
                  {r.kind} · {r.file.name} ×
                </button>
              ))}
            </details>
          </>
        )}
        {!finish && (
          <>
            <div className="direction">
              {image ? "Describe your image" : "Shot direction"}{" "}
              <button
                className="example"
                type="button"
                onClick={() =>
                  describe(
                    image
                      ? "A red sailboat crossing a silver lake in fog, wide film still"
                      : "Follow a red sailboat across a misty lake. Slow dolly in, gentle waves and distant gulls.",
                  )
                }
              >
                Use example
              </button>
            </div>
            <textarea
              aria-label="Shot direction"
              value={prompt}
              maxLength={4000}
              onChange={(e) => describe(e.target.value)}
              placeholder={image ? "Subject, setting and style…" : "Describe the motion, light and sound…"}
            />
            <div className="specs">
              {image ? (
                <>
                  <select aria-label="Size" value={size} onChange={(e) => resize(e.target.value)}>
                    {sizes.map((s) => (
                      <option key={s} value={s}>
                        {s === "2048x1152"
                          ? "Wide · 2K"
                          : s === "1152x2048"
                            ? "Portrait · 2K"
                            : s === "2048x2048"
                              ? "Square · 2K"
                              : "Square · 1K"}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    aria-label="Images"
                    min="1"
                    max="10"
                    value={count}
                    onChange={(e) => quantity(+e.target.value)}
                  />
                </>
              ) : (
                <>
                  {local ? (
                    <select
                      aria-label="Resolution"
                      value={Number(hd)}
                      onChange={(e) => quality(e.target.value === "1")}
                    >
                      <option value="0">720p</option>
                      <option value="1">1080p</option>
                    </select>
                  ) : (
                    <select
                      disabled={!!previous}
                      aria-label="Ratio"
                      value={ratio}
                      onChange={(e) => shape(e.target.value)}
                    >
                      {ratios.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  )}
                  <select aria-label="Seconds" value={seconds} onChange={(e) => length(+e.target.value)}>
                    {Array.from({ length: local ? 4 : 27 }, (_, i) => i + (local ? 2 : 4)).map((n) => (
                      <option key={n} value={n}>
                        {n} sec
                      </option>
                    ))}
                  </select>
                </>
              )}
            </div>
          </>
        )}
        {local && !owner && api.creditView && (
          <label>
            Use{" "}
            <select
              aria-label="Credit source"
              value={paid ? "paid" : "crew"}
              onChange={(e) => {
                setPaid(e.target.value === "paid");
                say("");
              }}
            >
              <option value="crew">Launch Crew · {api.creditView?.starterCredits ?? "Sign in"}</option>
              <option value="paid">Paid credits · {api.creditView?.credits ?? 0}</option>
            </select>
          </label>
        )}

        <output>
          {local && owner ? (
            "Owner access · 0 credits"
          ) : local ? (
            <>
              {spec.quote.credits} {free ? "starter" : "paid"} cr
              {api.creditView
                ? " · " +
                  Math.max(0, (free ? starter : api.creditView.credits) - spec.quote.credits) +
                  " left after"
                : " · Check balance at sign in"}
            </>
          ) : quote ? (
            <>
              {image
                ? count + (count === 1 ? " image" : " images")
                : seconds +
                  "s out + " +
                  quote.input.toFixed(2) +
                  "s in = " +
                  quote.units.toFixed(2) +
                  "s billed"}{" "}
              ·{" "}
              {hosted
                ? owner || trial
                  ? "0 credits"
                  : quote.credits +
                    (quote.credits===1?" paid Studio credit":" paid Studio credits") +
                    (api.creditView ? " · Balance " + api.creditView.credits : "")
                : "≈ $" + quote.usd.toFixed(2) + " " + provider}
            </>
          ) : null}
        </output>
        <button
          className="btn btn-cyan"
          disabled={!!invalid || (!finish && !prompt.trim()) || !!api.busy}
          onClick={() => void run()}
        >
          <Clapperboard size={17} />
          {!local && hosted && !config.hosted
            ? "Studio generation offline"
            : comfy && !config.comfy
              ? "GPU rendering off"
              : local
                ? finish
                  ? "Run " + action
                  : action + " shot"
                : image
                  ? "Create keyframes"
                  : "Generate video"}
        </button>
      </fieldset>
      {(message ||
        (invalid && invalid !== "Studio generation unavailable." && (api.creditView || !local || comfy))) && (
        <small role="status">{message || invalid}</small>
      )}
      {urls.map((url, i) => (
        <div className="result" key={url}>
          {image && <Image unoptimized width={480} height={270} src={url} alt={"Keyframe " + (i + 1)} />}
          <a href={url} download={"muse-" + (i + 1) + (image ? ".png" : ".mp4")} target="_blank" rel="noreferrer">
            Save {image ? "image" : "video"} {i + 1}
          </a>
          {image && (
            <button
              onClick={async () => {
                const result = await fetch(url);
                if (!result.ok) return say("Image unavailable.");
                const file = new File([await result.blob()], "keyframe.png", { type: "image/png" });
                attach([{ file, kind: "images", seconds: 0 }]);
                select("video");
                describe("");
              }}
            >
              Animate this image →
            </button>
          )}
        </div>
      ))}
      {local && !owner && api.creditView && starter < spec.quote.credits && (
        <button className="backlab" onClick={() => api.setCreditsOpen(true)}>
          Check balances and plans
        </button>
      )}
      {local && offer}
    </section>
  );
}
