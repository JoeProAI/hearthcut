"use client";
import { DirectionField } from "./DirectionField";
import { directionError } from "@/lib/shot-direction";
import { PRACTICE_SHOTS } from "@/lib/practice";
import { Plans } from "./Plans";
import { MyRenders } from "./MyRenders";
import { ReelPreview } from "./ReelPreview";
import type { Frame } from "../takes/media";
import { Session } from "./Session";

import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  Check,
  Film,
  Clapperboard,
  Repeat2,
  Captions,
  Smartphone,
  Disc3,
  Image as Photo,
  Upload,
  Layers,
  Ticket,
} from "lucide-react";
import dynamic from "next/dynamic";
import type { EditorController } from "./use-editor";
import { Create, FreeStrip, type Mode } from "./Create";
import "./start.css";
import "./workspace.css";

const Board = dynamic(() => import("../takes/Board"), {
  loading: () => <p role="status">Opening Six Takes…</p>,
});

export function StartHere({
  api,
  enter,
}: {
  api: EditorController;
  enter: (mode: "editor" | "music" | "key" | "keyImage" | "image" | "video" | "ltx" | "export" | "song", prompt?: string) => void;
}) {
  const [scene, setScene] = useState("Glide through a curling turquoise wave at sunset. Amber light shines through the water. Spray hits the lens as we emerge. One shot, natural surf, no music.");
  const [generator, reveal] = useState(false);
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
  const [invite, setInvite] = useState("");
  const [claiming, setClaiming] = useState(false);
  const [inviteMessage, setInviteMessage] = useState("");
  useEffect(() => {
    const token = /^#crew=([0-9a-f]{48})$/.exec(location.hash)?.[1];
    if (token) {
      setInvite(token);
      history.replaceState(history.state, "", location.pathname + location.search);
    }
  }, []);
  async function join() {
    if (!info.signedIn) return window.dispatchEvent(new Event("studio-sign-in"));
    setClaiming(true);
    try {
      const res = await fetch("/api/crew", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: invite }) });
      const data = await res.json();
      if (!res.ok) return setInviteMessage(data.error);
      setInvite("");
      setInviteMessage("");
      window.dispatchEvent(new Event("studio-auth"));
      void api.refreshCredits();
      if (!directionError(scene)) enter("video", scene);
    } catch { setInviteMessage("Could not confirm your samples. Check your account before retrying."); }
    finally { setClaiming(false); }
  }
  const [info, setInfo] = useState({
    enabled: false,
    shots: false,
    createImage: false,
    createVideo: false,
    signedIn: false,
    history: false,
    watermark: false,
    sandboxPlans: false,
    openCrew: false,
    crew: null as null | { video: boolean; image: boolean },
    paidHosted: false,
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
        .then((r) => {
          if (!r.ok) throw Error();
          return r.json();
        })
        .then(setInfo)
        .catch(() => warn("Could not check Studio access. Reload to check your credit options."));
    void refresh();
    window.addEventListener("studio-auth", refresh);
    return () => window.removeEventListener("studio-auth", refresh);
  }, []);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [clip]);
  function choose(file?: File, selected?: number) {
    if (!file) return;
    if (!file.type.startsWith("video/") && !/\.(mp4|mov|webm|m4v)$/i.test(file.name))
      return warn("Choose a video file such as MP4 or WebM.");
    if (file.size > 150 * 1024 * 1024) return warn("Choose a smaller video, up to 150 MB.");
    warn("");
    setExample(selected === undefined ? undefined : { index: selected });
    setClip(file);
  }
  const studioVideo = info.hosted && (info.paidHosted || !info.crew || info.crew.video);
  const canJoin = (info.openCrew || !!invite) && !info.owner && !info.crew;
  function generate() {
    const expanded = generator;
    return (
      <button
        className="generateChoice"
        aria-expanded={expanded}
        aria-controls={expanded ? "creation-options" : undefined}
        onClick={() => reveal(!expanded)}
      >
        <Layers size={17} /> More tools
      </button>
    );
  }
  function options() {
    if (!generator) return null;
    return (
      <div id="creation-options" className="creationOptions" role="group" aria-label="Other ways to create">
        {(["image", "video"] as const).map((kind) => {
          if (kind === "video" && !info.createVideo) return null;
          const image = kind === "image";
          const ready = image ? info.createImage : info.createVideo;
          const cost = ready
            ? info.owner
              ? "Owner access"
              : "1 " + kind + " from your balance"
            : info.hosted
              ? info.owner
                ? "Owner access"
                : info.crew ? (info.crew[kind] ? "Launch Crew · Free sample" : "Muse · Your key") : "Muse · Paid credits"
              : "Muse · Your key · Provider fees may apply";
          return (
            <button
              key={kind}
              disabled={busy}
              onClick={() => {
                reveal(false);
                if (ready) {
                  setReference(null);
                  select(kind);
                  window.scrollTo(0, 0);
                } else enter(info.hosted ? kind : image ? "keyImage" : "key");
              }}
            >
              <span>
                {image ? "Generate an image" : "Create with LTX 2.5"}
                <small>{cost}</small>
              </span>
              <ArrowRight size={16} />
            </button>
          );
        })}
      </div>
    );
  }
  if (clip)
    return (
      <div className="takes-entry" onKeyDown={(e) => e.stopPropagation()}>
        <Board
          practice={api.practice}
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
      className="welcome workspace"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (mode === "edit") choose(e.dataTransfer.files[0], undefined);
      }}
    >
      <header>
        <div>
          <a href="https://dollargif.com" className="start-brand">
            dollar<i>gif</i>
            <span>STUDIO</span>
          </a>
          <a href={info.createImage && info.createVideo ? "#plans" : mode === "edit" ? "#free-tools" : "#plans"}>{info.createImage && info.createVideo ? "Plans" : "Free tools"}</a>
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
        {info.signedIn && api.creditView && (info.hosted || info.createImage || info.createVideo) && (
          <span>
            {info.owner ? "Owner access" : info.hosted ? `${api.creditView.credits} paid credits` :
              `${api.creditView.allowance?.images ?? 0} images · ${api.creditView.allowance?.videos ?? 0} videos left`}
          </span>
        )}
      </div>
      <main id="tools">

        {mode !== "edit" && (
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
          <section className="premiere">
            <div className="project-start">
              <div className="directorTag"><Clapperboard size={17} /> Muse Video 2</div>
              <h1>Direct your shot.</h1>
              <p>Generate cinematic shots with Muse Video 2. Trim clips, add transitions, film looks and captions, then export 16:9, 9:16 or GIF in your browser.</p>
              <div className="packLine">Pay-as-you-go credit packs. No subscription required.</div>
              <DirectionField label="Shot direction" value={scene} onChange={setScene} disabled={claiming}
                placeholder="Describe the subject, camera movement and sound…" />
              <button className="directMuse" disabled={busy || claiming || !!directionError(scene)}
                onClick={() => canJoin ? void join() : enter(studioVideo ? "video" : "key", scene)}>
                {canJoin ? claiming ? "Claiming…" : info.signedIn ? "Claim my free Muse shot" : "Sign in for a free Muse shot" : "Continue to Muse Video 2"} <ArrowRight size={18} />
              </button>
              <div className="sceneCost">{canJoin ? "Get 5 seconds of video and one image per verified account while the launch budget lasts. No card." : studioVideo ? info.owner ? "Owner access" : info.crew?.video ? "One free sample · Review before generating" : "Review the credit cost before generating" : "This session needs a Meta or OpenRouter key. Your provider bills you."}</div>
              {canJoin && <button className="useKey" disabled={claiming || !!directionError(scene)} onClick={() => enter("key", scene)}>Use my Meta or OpenRouter key instead</button>}
              {inviteMessage && <p role="status">{inviteMessage}</p>}
              <input
                hidden
                ref={picker}
                type="file"
                accept="video/*"
                aria-label="Your video"
                onChange={(e) => {
                  choose(e.target.files?.[0], intent);
                  e.target.value = "";
                }}
              />
              <div className="project-actions">
                <button
                  onClick={() => {
                    prefer(undefined);
                    picker.current?.click();
                  }}
                >
                  <Upload size={18} />
                  Upload video
                </button>
                {generate()}
              </div>
              {options()}
              <small>
                <Check size={15} />
                Free editing · No sign in{!info.watermark && " · No watermark"}
              </small>
              {error && <p role="alert">{error}</p>}
            </div>
            <ReelPreview practice={api.practice}
              open={() => {
                enter("editor");
              }}
            />
          </section>
        )}
        {mode === "edit" && (
          <>
            {info.crew && <section className="earlyCrew">
              <div><strong>Launch Crew · Your samples</strong>
                <p>{info.crew.video ? "One 5 second video" : "Video used"} · {info.crew.image ? "One image" : "Image used"}</p>
                <p>Choose a personal key for longer shots or references. Your provider bills you.</p>
              </div>
              <button onClick={() => enter(info.hosted && info.crew?.video ? "video" : "key")}>Muse Video 2 · {info.hosted && info.crew.video ? "5s free" : "Your key"}</button>
              <button onClick={() => enter(info.hosted && info.crew?.image ? "image" : "keyImage")}>Muse Image 2 · {info.hosted && info.crew.image ? "1 free" : "Your key"}</button>
            </section>}
            <button className="songEntry" onClick={() => enter("song")}>
              <Disc3 aria-hidden="true" size={34} />
              <span><strong>Song to Video</strong>
                <small>Start with a finished song or a Suno link. Build a storyboard cut to the beat.</small>
              </span>
              <ArrowRight size={21} />
            </button>
            <section id="free-tools" className="bench" aria-label="Quick tools">
              <div className="bench-title">
                <h2>Edit your footage</h2>
                <button onClick={() => enter("editor")}>
                  <Film size={17} /> {api.demo ? "Full editor" : "Resume edit"} <ArrowRight size={16} />
                </button>
              </div>
              <div className="tool-deck">
                {(
                  [
                    ["Make a GIF", 2, Repeat2, "Loop a moment"],
                    ["Cut a montage", 1, Clapperboard, "Join highlights"],
                    ["Go vertical", 3, Smartphone, "Frame for 9:16"],
                    ["Add captions", 4, Captions, "Highlight words"],
                    ["Make a cover", 5, Photo, "Save a PNG"],
                  ] as const
                ).map(([label, i, Icon, hint]) => (
                  <button
                    key={i}
                    className={"asset-tool tool-" + i}
                    onClick={() => {
                      prefer(i);
                      picker.current?.click();
                    }}
                  >
                    <Icon size={26} strokeWidth={1.75} />
                    <strong>{label}</strong>
                    <small>{hint}</small>
                  </button>
                ))}
              </div>
              <div className="upload-hint">Choose a clip for Six Takes · 2 to 30 seconds · Up to 150 MB</div>
            </section>
            {info.signedIn && info.history && <MyRenders />}
            <button
              className="daily-feature"
              onClick={() => {
                setExample({ index: day });
                setClip("sample");
              }}
            >
              <video aria-hidden="true" playsInline muted preload="metadata"
                poster={api.practice ? undefined : "/reel/pacific-drift-poster.jpg"}
                src={api.practice ? PRACTICE_SHOTS[2].url : "/reel/pacific-drift-preview.mp4"} />
              <span>
                <small>DAILY CHALLENGE</small>
                <strong>
                  {
                    [
                      "Open on the biggest moment.",
                      "Build a montage in three beats.",
                      "Loop a wave into a reaction GIF.",
                      "Frame the coast for a vertical reel.",
                      "Tell the story with the sound off.",
                      "Design a cover in four words.",
                    ][day]
                  }
                </strong>
              </span>
              <b>
                Try it free <ArrowRight size={17} />
              </b>
            </button>
          </>
        )}
        <FreeStrip />
        <section id={info.createImage && info.createVideo ? undefined : "plans"} className="costs" aria-label="Free and paid features">
          <div className="cost-title">
            <h2>What’s included?</h2>
            {info.createImage && info.createVideo && <a href="/docs/credits" target="_blank" rel="noreferrer">
              Credit calculator <ArrowRight size={14} />
            </a>}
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
            {info.createImage && info.createVideo ? <article>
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
            </article> : <article>
              <div><Clapperboard size={19} />{api.practice ? "Practice footage" : "Generated with Muse Video 2"}</div>
              <h3>Edit a wave sequence</h3>
              <p>Try five cuts and a cover with sample footage. No account needed.</p>
              <button disabled={busy} onClick={() => { setExample(undefined); setClip("sample"); }}>
                Try Six Takes <ArrowRight size={15} />
              </button>
            </article>}
            <article>
              <div>
                <Layers size={19} />
                {info.owner && info.hosted
                  ? "Owner access"
                  : info.hosted
                    ? info.crew ? "Launch Crew" : "Paid · Muse AI"
                    : "Your provider bills you"}
              </div>
              <h3>Muse Video 2 and Image 2</h3>
              <p>
                {info.owner && info.hosted
                  ? "Studio covers your Muse renders."
                  : !info.hosted
                    ? "Use your own API key to generate images or videos. Studio charges no credits. Provider fees may apply."
                    : info.crew ? "Try a short video and one image from text. Add a personal key for more." : "Welcome allowances exclude Muse. Pay 1 credit per second of input and output or per 5 images. Your provider bills personal keys."}
              </p>
              <button disabled={busy} onClick={() => enter(info.hosted ? "video" : "key")}>
                {info.hosted ? "Open Muse" : "Use your own key"} <ArrowRight size={15} />
              </button>
            </article>
          </div>
        </section>
        {info.createImage && info.createVideo && <Plans
          ready={info.createImage && info.createVideo}
          signedIn={info.signedIn}
          sandbox={info.sandboxPlans}
        />}
      </main>
    </div>
  );
}
