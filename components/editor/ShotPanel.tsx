"use client";
import { Repeat2, MoveRight, Blend, Waves, Maximize2, Zap, Ticket, Clapperboard } from "lucide-react";
import { useEffect, useState } from "react";
import { watchStages } from "@/lib/progress";
import { inspectVideo, museQuote, ratios, sizes } from "@/lib/muse";
import { shots, shotQuote, type Shot } from "@/lib/shots";
import type { EditorController } from "./use-editor";

async function post(path: string, data: object, key = "") {
  const r = await fetch("/api/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(key ? { "x-meta-key": key } : {}) },
    body: JSON.stringify(data),
    redirect: "error",
  });
  const result = await r.json();
  if (!r.ok) throw Error(result.error || "Request failed.");
  return result;
}
async function upload(file: Blob, name: string) {
  const ext = name
    .toLowerCase()
    .split(".")
    .pop()
    ?.replace(/^jpeg$/, "jpg");
  const entry = await post("media", { size: file.size, ext });
  if (!(await fetch(entry.url, { method: "PUT", headers: { "If-None-Match": "*" }, body: file })).ok)
    throw Error("Upload failed.");
  return entry.name as string;
}
type Ref = { file: File; kind: "images" | "videos" | "audios" | "previous"; seconds: number };
export function ShotPanel({ api }: { api: EditorController }) {
  const [mode, modeSet] = useState("ltx"),
    [action, choose] = useState<Shot>("Retake"),
    [prompt, describe] = useState(""),
    [hd, quality] = useState(false),
    [seconds, length] = useState(5);
  const [paid, setPaid] = useState(false);
  const [config, configure] = useState({ hosted: false, shots: false, watermark: null as boolean | null }),
    [hosted, pro] = useState(false),
    [key, enter] = useState(""),
    [refs, attach] = useState<Ref[]>([]),
    [count, quantity] = useState(1),
    [ratio, shape] = useState("16:9"),
    [size, resize] = useState(sizes[0]);
  const [message, say] = useState(""),
    [busy, wait] = useState(false),
    [urls, show] = useState<string[]>([]);
  useEffect(() => {
    fetch("/api/session")
      .then((r) => r.json())
      .then(configure)
      .catch(() => {});
  }, []);
  const index = api.videoClips.findIndex((c) => c.id === api.selectedId),
    target = api.videoClips[index],
    next = api.videoClips[index + 1];
  const local = mode === "ltx",
    image = mode === "image",
    spec = shotQuote(action, hd),
    finish = local && spec.finish;
  const duration = target ? target.end - target.start : 0;
  const selected = refs.filter((r) => !image || r.kind === "images");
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
      if (!hosted && !key.trim()) invalid = "Enter your Meta key.";
    } else if (!target || !api.assetFor(target.assetId)?.url) invalid = "Select an imported shot.";
    else if (action === "Bridge" && (!next || !api.assetFor(next.assetId)?.url))
      invalid = "Select a shot with another clip after it.";
    else if ((finish || action === "Retake") && duration > 5.001) invalid = "Split this beat to five seconds or less.";
    else if (!api.creditView) invalid = "Sign in for 10 starter credits.";
    else if (!paid && api.creditView.starterCredits < spec.quote.credits)
      invalid = "Not enough starter credits. Choose paid credits or a smaller shot.";
    else if (paid && api.creditView.credits < spec.quote.credits) invalid = "Not enough paid credits.";
    else if (!config.shots) invalid = "Spot launches await approval.";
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
        added.push({ file, kind, seconds: kind === "previous" || kind === "videos" ? await inspectVideo(file) : 0 });
      }
      attach((old) => [...old.filter((r) => !prior || r.kind !== "previous"), ...added]);
    } catch {
      say("Use an unrotated 720p MP4 or MOV at 24 fps.");
    } finally {
      wait(false);
    }
  }
  async function run() {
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
        const topic = "shot:" + crypto.randomUUID();
        const stop = await watchStages(topic, say).catch(() => () => {});
        try {
          result = await post("shot", {
            action,
            prompt,
            hd,
            seconds: finish ? duration : seconds,
            sources,
            cap: api.activeCap,
            topic,
            expected: free ? 0 : spec.quote.credits,
          });
        } finally {
          stop();
        }
      } else {
        const inputs: { images: string[]; videos: string[]; audios: string[]; previous?: string } = {
          images: [],
          videos: [],
          audios: [],
        };
        for (const ref of selected) {
          const name = await upload(ref.file, ref.file.name);
          if (ref.kind === "previous") inputs.previous = name;
          else inputs[ref.kind].push(name);
        }
        const token = hosted ? "" : key.trim();
        say("Submitting to Meta…");
        result = await post(
          "muse",
          { kind: mode, count: image ? count : seconds, prompt, ratio, size, hosted, ...inputs, units: quote?.units },
          token,
        );
        if (!image) {
          const ticket = { id: result.id, signature: result.signature, hosted };
          for (let i = 0; i < 180 && !result.urls; i++) {
            say("Meta · " + (result.status || "queued"));
            await new Promise((resolve) => setTimeout(resolve, 4000));
            result = await post("muse", ticket, token);
          }
        }
      }
      if (!result.urls) throw Error("Timed out. Check your provider before retrying.");
      show(result.urls);
      if (!image) {
        const response = await fetch(result.urls[0]);
        if (!response.ok) throw Error("Use the result link to recover the clip.");
        await api.addFiles(
          [new File([await response.blob()], (local ? action : "Muse") + ".mp4", { type: "video/mp4" })],
          local ? { target, insert: action === "Extend" || action === "Bridge", compare: finish } : undefined,
        );
      }
      say("Render ready.");
    } catch (e) {
      say((e as Error).message);
    } finally {
      wait(false);
      void api.refreshCredits();
    }
  }
  const free = !paid;
  return (
    <section className="shots">
      <header className="lab-title">
        <h2>Shot lab</h2>
        <span>{target ? "Shot " + String(index + 1).padStart(2, "0") : "New take"}</span>
      </header>{" "}
      <fieldset disabled={busy}>
        <div className="engine-row">
          <span>Model</span>
          <select
            aria-label="Engine"
            value={mode}
            onChange={(e) => {
              modeSet(e.target.value);
              length(5);
              say("");
              show([]);
            }}
          >
            <option value="ltx">LTX-2.5 · Daytona GPU</option>
            <option value="video">Muse Video 2.0 · 20 refs · BYOK{config.hosted ? " / Pro" : ""}</option>
            <option value="image">Muse Image 2.0 · 2K · BYOK{config.hosted ? " / Pro" : ""}</option>
          </select>
        </div>
        {local ? (
          <>
            <div className="shot-actions">
              {shots.map((a, i) => {
                const Icon = [Repeat2, MoveRight, Blend, Waves, Maximize2, Zap][i];
                return (
                  <button
                    key={a}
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
              {finish
                ? (action === "RIFE" ? "RIFE 60 fps" : action === "SeedVR2" ? "SeedVR2 2×" : "FlashVSR") +
                  " · Compare details at 3×."
                : action === "Retake"
                  ? "Replace this beat from its opening frame."
                  : action === "Extend"
                    ? "Continue from the final frame."
                    : "Join this shot to the next with a new beat."}
            </small>
          </>
        ) : (
          <>
            {config.hosted && (
              <label>
                <input type="checkbox" checked={hosted} onChange={(e) => pro(e.target.checked)} /> Use Pro credits
              </label>
            )}
            {!hosted && (
              <>
                <input
                  type="password"
                  autoComplete="off"
                  aria-label="Meta key"
                  placeholder="dev.meta.ai key · memory only"
                  value={key}
                  onChange={(e) => enter(e.target.value)}
                />
                <button onClick={() => enter("")}>Clear Key</button>
              </>
            )}
            <label>
              Add references
              <input
                type="file"
                multiple
                accept={image ? "image/*" : "image/*,audio/*,video/mp4,video/quicktime"}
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
          </>
        )}
        {!finish && (
          <>
            <label className="direction">Shot direction</label>
            <textarea
              aria-label="Shot direction"
              value={prompt}
              maxLength={4000}
              onChange={(e) => describe(e.target.value)}
              placeholder="Describe the motion, light and sound…"
            />
            <div className="specs">
              {image ? (
                <>
                  <select aria-label="Size" value={size} onChange={(e) => resize(e.target.value)}>
                    {sizes.map((s) => (
                      <option key={s}>{s}</option>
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
                    <select aria-label="Ratio" value={ratio} onChange={(e) => shape(e.target.value)}>
                      {ratios.map((s) => (
                        <option key={s}>{s}</option>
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
        {local && api.creditView && (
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
        {!local && !hosted && <small>0 studio credits. Meta bills your key directly.</small>}
        <output>
          {local ? (
            <>
              {spec.quote.credits} {free ? "starter" : "paid"} cr
              {spec.warm > 0 ? " · $" + spec.warm.toFixed(4) + " warm / 5s" : " · unbenchmarked"}
            </>
          ) : quote ? (
            <>
              {image
                ? count + " images"
                : seconds + "s out + " + quote.input.toFixed(2) + "s in = " + quote.units.toFixed(2) + "s billed"}{" "}
              · {hosted ? quote.credits + " cr" : "$" + quote.usd.toFixed(2) + " Meta"}
            </>
          ) : null}
        </output>
        <button
          className="btn btn-cyan"
          disabled={!!invalid || (!finish && !prompt.trim()) || !!api.busy}
          onClick={() => void run()}
        >
          <Clapperboard size={17} />
          {local ? (finish ? "Run " + action : action + " shot") : image ? "Create keyframes" : "Generate video"}
        </button>
      </fieldset>
      {(message || (invalid && api.creditView)) && <small role="status">{message || invalid}</small>}
      <div className="launch-badge">
        <Ticket size={17} />{" "}
        <div>
          <b>Free Launch Crew</b> {config.watermark === false ? "(Early Access · No Watermark)" : "(Early Access)"}
          <small>
            {api.creditView
              ? api.creditView.starterCredits + " starter credits left. "
              : "Sign in for 10 starter credits. "}
            {config.watermark === false
              ? "Free exports stay clean during early testing."
              : config.watermark
                ? "Free GPU shots carry the studio.dollargif.com mark."
                : ""}
          </small>
        </div>
      </div>
      {urls.map((url, i) => (
        <a key={i} href={url} target="_blank" rel="noreferrer">
          Open result {i + 1} ↗
        </a>
      ))}
    </section>
  );
}
