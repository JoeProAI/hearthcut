"use client";
import { MyRenders } from "./MyRenders";
import { Session } from "./Session";

import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  Check,
  Film,
  Play,
  Upload,
  WandSparkles,
  Ticket,
} from "lucide-react";
import dynamic from "next/dynamic";
import type { EditorController } from "./use-editor";
import { Create, FreeStrip, type Mode } from "./Create";
import "./start.css";

const Board = dynamic(() => import("../takes/Board"), {
  loading: () => <p role="status">Opening Six Takes…</p>,
});
const scenes = ["8150552", "8677886", "4440999", "4873241"];

export function StartHere({
  api,
  enter,
}: {
  api: EditorController;
  enter: (mode: "editor" | "key" | "video" | "ltx" | "export") => void;
}) {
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
    history:false,
    hosted: false,
    owner: false,
  });
  const picker = useRef<HTMLInputElement>(null);
  const [scene, setScene] = useState(0);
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
    if (file) setClip(file);
  }
  if (clip)
    return (
      <div className="takes-entry" onKeyDown={(e) => e.stopPropagation()}>
        <Board
          initialFile={clip === "sample" ? undefined : clip}
          onExit={() => setClip(null)}
          exitLabel="Start"
          transferLabel={
            api.demo
              ? "Continue to video export"
              : "Append to timeline and export"
          }
          transfer={async (file, beats) => {
            if (!(await api.appendTake(file, beats)))
              throw Error("Could not load clip");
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
          <a href="/docs" target="_blank" rel="noreferrer">
            <BookOpen size={17} /> Guides
          </a>
          <button disabled={busy} onClick={() => enter("editor")}>
            {api.demo ? "Open editor" : "Resume edit"} <ArrowRight size={16} />
          </button>
        </div>
      </header>
      <FreeStrip />
      <div className="walletLine">{info.signedIn && api.creditView && <span>{info.owner?"Owner access":api.creditView.starterCredits+" starter · "+api.creditView.credits+" paid credits"}</span>}<Session /></div>
      <main>
        {info.signedIn && info.history && <MyRenders/>}
        <nav className="startModes" aria-label="What do you want to do?">
          {(["edit", "video", "image"] as const).map((item, i) => (
            <button
              key={item}
              disabled={busy}
              aria-pressed={mode === item}
              onClick={() => select(item)}
            >
              {["Edit a video", "Create a video", "Create an image"][i]}
              <span>
                {i === 0
                  ? "Free"
                  : info.owner
                    ? "Owner access"
                    : i === 1
                      ? "2 credits"
                      : "1 credit"}
              </span>
            </button>
          ))}
        </nav>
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
                <Check size={15} /> Free · No account or card needed
              </div>
              <h1>
                One clip. <em>Six takes.</em>
              </h1>
              <p>
                Get five edits and a cover. Download for free, with no credits
                or watermark during early testing.
              </p>
              <ol>
                <li>
                  <b>1</b>Choose a video from your device.
                </li>
                <li>
                  <b>2</b>Preview the cuts and pick one.
                </li>
                <li>
                  <b>3</b>Save a GIF, a cover or a video.
                </li>
              </ol>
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
                <button onClick={() => picker.current?.click()}>
                  <Upload size={18} />
                  Choose a video · Free
                </button>
                <button onClick={() => setClip("sample")}>
                  <Play size={15} />
                  Try the sample
                </button>
              </div>
              <small>
                2 to 30 seconds · Up to 150 MB · Stays on your device
              </small>
            </div>
            <div className="sample-film">
              <button
                className="frame"
                aria-label="Try Six Takes with Pacific Drift"
                onClick={() => setClip("sample")}
              >
                <video
                  key={scene}
                  muted
                  playsInline
                  preload="auto"
                  src={"/reel/" + scenes[scene] + ".webm#t=0.35"}
                />
                <span className="frame-caption">
                  <span>FREE SAMPLE &nbsp; / &nbsp; 12 SEC</span>Pacific Drift
                </span>
                <span className="watch">
                  <Play size={20} fill="currentColor" />
                </span>
              </button>
              <div className="film-frames">
                {scenes.map((s, i) => (
                  <button
                    key={s}
                    aria-label={"Preview scene " + (i + 1)}
                    aria-pressed={scene === i}
                    onClick={() => setScene(i)}
                  >
                    <video
                      muted
                      playsInline
                      preload="metadata"
                      src={"/reel/" + s + ".webm#t=1.2"}
                    />
                    <span>0{i + 1}</span>
                  </button>
                ))}
              </div>
            </div>
          </section>
        )}
        <section className="costs" aria-label="Free and paid features">
          <div className="cost-title">
            <h2>What’s free?</h2>
            <a href="/docs/credits" target="_blank" rel="noreferrer">
              Credit calculator <ArrowRight size={14} />
            </a>
          </div>
          <div className="cost-options">
            <article>
              <div>
                <Film size={19} />
                Free now
              </div>
              <h3>Edit and download</h3>
              <p>
                Six Takes, trimming, captions and GIF, PNG, MP4 or WebM
                downloads. No credits needed.
              </p>
              <button disabled={busy} onClick={() => enter("editor")}>
                Open the full editor <ArrowRight size={15} />
              </button>
            </article>
            <article>
              <div>
                <Ticket size={19} />
                {info.owner
                  ? "Owner access"
                  : "10 free credits at first sign in"}
              </div>
              <h3>Create or improve footage</h3>
              <p>
                {info.owner
                  ? "Studio covers generation and shot edits within the daily team limit."
                  : "Create 5 videos or 10 images. You can also smooth a clip for 1 credit, edit a shot for 2 or upscale for 4."}
              </p>
              {!info.enabled || !info.shots ? (
                <span>
                  {!info.createVideo && !info.createImage
                    ? "GPU tools off in this preview"
                    : "Shot edits unavailable"}
                </span>
              ) : (
                <button disabled={busy} onClick={() => enter("ltx")}>
                  Improve a shot <ArrowRight size={15} />
                </button>
              )}
            </article>
            <article>
              <div>
                <WandSparkles size={19} />
                {info.owner && info.hosted ? "Owner access" : "Paid · Muse AI"}
              </div>
              <h3>Premium generation with Muse</h3>
              <p>
                {info.owner && info.hosted
                  ? "Studio covers your Muse renders."
                  : "Starter credits don’t cover Muse. Pay 1 credit per second of input and output or per 5 images. Your provider bills personal keys."}
              </p>
              <button
                disabled={busy}
                onClick={() => enter(info.hosted ? "video" : "key")}
              >
                {info.hosted ? "Open Muse" : "Use your own key"}{" "}
                <ArrowRight size={15} />
              </button>
            </article>
          </div>
        </section>
      </main>
    </div>
  );
}
