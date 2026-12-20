"use client";
import { Plans } from "./Plans";
import { MyRenders } from "./MyRenders";
import { Example } from "../takes/Example";
import type { Frame } from "../takes/media";
import { Session } from "./Session";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, BookOpen, Check, Film, Play, Upload, WandSparkles, Ticket } from "lucide-react";
import dynamic from "next/dynamic";
import type { EditorController } from "./use-editor";
import { Create, FreeStrip, type Mode } from "./Create";
import "./start.css";

const Board = dynamic(() => import("../takes/Board"), {
  loading: () => <p role="status">Opening Six Takes…</p>,
});

export function StartHere({
  api,
  enter,
}: {
  api: EditorController;
  enter: (mode: "editor" | "music" | "key" | "keyImage" | "image" | "video" | "ltx" | "export") => void;
}) {
  const [generator, reveal] = useState<"hero" | "tools" | null>(null);
  const [day, setDay] = useState(0);
  useEffect(() => {
    const refresh = () => setDay(Math.floor(Date.now() / 86400000) % 6);
    refresh();
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, []);
  const [mode, select] = useState<Mode>("edit");
  const [busy, lock] = useState(false);
  const [reference, setReference] = useState<File | null>(null);
  const [clip, setClip] = useState<File | "sample" | null>(null);
  const [info, setInfo] = useState({
    enabled: false,
    shots: false,
    createImage: false,
    createVideo: false,
    signedIn: false,
    history: false,
    watermark: false,
    sandboxPlans: false,
    hosted: false,
    owner: false,
  });
  const picker = useRef<HTMLInputElement>(null);
  const [example, setExample] = useState<{ index: number; frames?: Frame[] }>();
  const [intent, prefer] = useState<number>();
  const [error, warn] = useState("");
  useEffect(() => {
    const refresh = () =>
      fetch("/api/session", { cache: "no-store" })
        .then((r) => r.json())
        .then(setInfo)
        .catch(() => {});
    void refresh();
    window.addEventListener("studio-auth", refresh);
    return () => window.removeEventListener("studio-auth", refresh);
  }, []);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [clip]);
  function choose(file?: File) {
    if (!file) return;
    if (!file.type.startsWith("video/") && !/\.(mp4|mov|webm|m4v)$/i.test(file.name))
      return warn("Choose a video file such as MP4 or WebM.");
    if (file.size > 150 * 1024 * 1024) return warn("Choose a smaller video, up to 150 MB.");
    warn("");
    setExample(intent === undefined ? undefined : { index: intent });
    setClip(file);
  }
  function generate(place: "hero" | "tools") {
    const expanded = generator === place;
    return <button className="generateChoice" aria-expanded={expanded} aria-controls={expanded ? "creation-options" : undefined}
      onClick={() => reveal(expanded ? null : place)}>
      <WandSparkles size={17} /> Generate content
    </button>;
  }
  function options(place: "hero" | "tools") {
    if (generator !== place) return null;
    return <div id="creation-options" className="creationOptions" role="group" aria-label="Generate content">
      {(["image","video"] as const).map(kind => {
        const image = kind === "image";
        const ready = image ? info.createImage : info.createVideo;
        const cost = ready ? (info.owner ? "Owner access" : "1 "+kind+" from your balance")
          : info.hosted ? (info.owner ? "Owner access" : "Muse · Paid credits") : "Muse · Your key · Provider fees may apply";
        return <button key={kind} disabled={busy} onClick={() => {
          reveal(null);
          if (ready) {
            setReference(null);
            select(kind);
            window.scrollTo(0,0);
          } else enter(info.hosted ? kind : image ? "keyImage" : "key");
        }}>
          <span>{image ? "Generate an image" : "Generate a video"}<small>{cost}</small></span>
          <ArrowRight size={16}/>
        </button>;
      })}
    </div>;
  }
  if (clip)
    return (
      <div className="takes-entry" onKeyDown={(e) => e.stopPropagation()}>
        <Board
          initialChoice={example?.index}
          initialFrames={example?.frames}
          initialFile={clip === "sample" ? undefined : clip}
          onExit={() => {
            setExample(undefined);
            setClip(null);
          }}
          exitLabel="Start"
          transferLabel={api.demo ? "Continue to video export" : "Append to timeline and export"}
          transfer={async (file, beats) => {
            if (!(await api.appendTake(file, beats))) throw Error("Could not load clip");
            enter("export");
          }}
        />
      </div>
    );
  return (
    <div
      className="welcome"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (mode === "edit") choose(e.dataTransfer.files[0]);
      }}
    >
      <header>
        <div>
          <a href="https://dollargif.com" className="start-brand">
            dollar<i>gif</i>
            <span>STUDIO</span>
          </a>
          <a href="#plans">Plans</a>
          <a href="/docs" target="_blank" rel="noreferrer">
            <BookOpen size={17} /> Guides
          </a>
          <button className="editorLink" disabled={busy} onClick={() => enter("editor")}>
            {api.demo ? "Open editor" : "Resume edit"} <ArrowRight size={16} />
          </button>
          <div className="walletLine">
            <Session />
          </div>
        </div>
      </header>

      <div className="walletLine">
        {info.signedIn && api.creditView && (
          <span>
            {info.owner
              ? "Owner access"
              : (api.creditView.allowance?.images ?? 0)+" images · "+(api.creditView.allowance?.videos ?? 0)+" videos left"}
          </span>
        )}
      </div>
      <main id="tools">
        {info.signedIn && info.history && <MyRenders />}
        {(info.createVideo || info.createImage || mode !== "edit") && (
          <nav className="startModes" aria-label="What do you want to do?">
            {(["edit", "video", "image"] as const).map(
              (item, i) =>
                (item === "edit" || (item === "video" ? info.createVideo : info.createImage)) && (
                  <button
                    key={item}
                    disabled={busy}
                    aria-pressed={mode === item}
                    onClick={() => select(item)}
                  >
                    {["Use my video", "Generate video", "Generate image"][i]}
                    <span>
                      {i === 0 ? "Free" : info.owner ? "Owner access" : i === 1 ? "1 video" : "1 image"}
                    </span>
                  </button>
                ),
            )}
          </nav>
        )}
        {mode !== "edit" ? (
          <Create
            key={mode}
            mode={mode}
            api={api}
            info={info}
            busy={busy}
            lock={lock}
            reference={reference}
            setReference={setReference}
            edit={choose}
            animate={(file) => {
              setReference(file);
              select("video");
            }}
          />
        ) : (
          <section className="first-cut">
            <div className="invitation">
              <div className="eyebrow">
                <Check size={15} /> Free editing · No sign in{!info.watermark && " · No watermark"}
              </div>
              <h1>
                Create videos,
                <br />
                <em>GIFs and images.</em>
              </h1>
              <p>
                Start with a prompt or your own footage. Find highlights, cut to music, add captions and
                export a vertical reel, a reaction GIF or a cover.
              </p>
              <input
                hidden
                ref={picker}
                type="file"
                accept="video/*"
                aria-label="Your video"
                onChange={(e) => {
                  choose(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
              <div className="start-actions">
                <button
                  onClick={() => {
                    prefer(undefined);
                    picker.current?.click();
                  }}
                >
                  <Upload size={18} />
                  Upload video
                </button>
                {generate("hero")}
              </div>
              {options("hero")}
              <div className="quickEntry">
                <button onClick={() => enter("editor")}><Film size={16} /> Open full editor</button>
                <button
                  onClick={() => {
                    setExample(undefined);
                    setClip("sample");
                  }}
                >
                  <Play size={15} />
                  Try a sample
                </button>
              </div>
              <small>Six Takes uploads · 2 to 30 seconds · Up to 150 MB</small>
              {error && <p role="alert">{error}</p>}
            </div>
            <Example
              open={(index, frames) => {
                setExample({ index, frames });
                setClip("sample");
              }}
            />
          </section>
        )}
        <FreeStrip />
        {mode === "edit" && (
          <section className="shortcuts">
            <h2>What do you want to make?</h2>
            <div className="toolChoices">
              {generate("tools")}
              <button onClick={()=>enter("music")}>Make music <ArrowRight size={15}/></button>
              {(
                [
                  ["Make a GIF", 2],
                  ["Cut a montage", 1],
                  ["Go vertical", 3],
                  ["Add captions", 4],
                  ["Make a cover", 5],
                ] as const
              ).map(([label, i]) => (
                <button
                  key={i}
                  onClick={() => {
                    prefer(i);
                    picker.current?.click();
                  }}
                >
                  {label}
                  <ArrowRight size={15} />
                </button>
              ))}
            </div>
            {options("tools")}
            <button className="dailyCut" onClick={() => {
              setExample({ index: day });
              setClip("sample");
            }}>
              <strong>Today’s free challenge</strong>
              <span>{["Open on the biggest moment.", "Build a montage in three beats.", "Loop a wave into a reaction GIF.", "Frame the coast for a vertical reel.", "Tell the story with the sound off.", "Design a cover in four words."][day]}</span>
              <b>Try with sample <ArrowRight size={15}/></b>
            </button>
          </section>
        )}
        <section className="costs" aria-label="Free and paid features">
          <div className="cost-title">
            <h2>More ways to create</h2>
            <a href="/docs/credits" target="_blank" rel="noreferrer">
              Credit calculator <ArrowRight size={14} />
            </a>
          </div>
          <div className="cost-options">
            <article>
              <div>
                <Film size={19} />
                Free without an account
              </div>
              <h3>Trim, caption and export</h3>
              <p>
                Save silent previews, GIFs and covers. For MP4 or WebM with audio, open your own clip in the
                editor.
              </p>
              <button disabled={busy} onClick={() => enter("editor")}>
                Open the full editor <ArrowRight size={15} />
              </button>
            </article>
            <article>
              <div>
                <Ticket size={19} />
                {info.owner ? "Owner access" : "Free Launch Crew"}
              </div>
              <h3>{info.owner ? "Team account" : "10 images + 2 videos"}</h3>
              <p>
                {info.owner
                  ? "Your team allowance applies to supported cloud renders."
                  : "A one time welcome allowance for Studio generation. No subscription."}
                
              </p>
              {info.shots ? (
                <button disabled={busy} onClick={() => enter("ltx")}>
                  Improve a shot <ArrowRight size={15} />
                </button>
              ) : info.signedIn ? (
                <span>Browser exports never use credits.</span>
              ) : (
                info.enabled && (
                  <button onClick={() => window.dispatchEvent(new Event("studio-sign-in"))}>
                    Sign in for free <ArrowRight size={15} />
                  </button>
                )
              )}
            </article>
            <article>
              <div>
                <WandSparkles size={19} />
                {info.owner && info.hosted
                  ? "Owner access"
                  : info.hosted
                    ? "Paid · Muse AI"
                    : "Your provider bills you"}
              </div>
              <h3>Create with Muse</h3>
              <p>
                {info.owner && info.hosted
                  ? "Studio covers your Muse renders."
                  : !info.hosted
                    ? "Use your own API key to generate images or videos. Studio charges no credits. Provider fees may apply."
                    : "Welcome allowances exclude Muse. Pay 1 credit per second of input and output or per 5 images. Your provider bills personal keys."}
              </p>
              <button disabled={busy} onClick={() => enter(info.hosted ? "video" : "key")}>
                {info.hosted ? "Open Muse" : "Use your own key"} <ArrowRight size={15} />
              </button>
            </article>
          </div>
        </section>
        <Plans ready={info.createImage && info.createVideo} signedIn={info.signedIn} sandbox={info.sandboxPlans}/>
      </main>
    </div>
  );
}
