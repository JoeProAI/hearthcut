"use client";

import { StartHere } from "./StartHere";
import { useEffect, useRef, useState } from "react";
import { formatTimecode } from "@/lib/format";
import type { AspectId } from "@/lib/types";
import {
  ArrowLeft,
  BookOpen,
  Clapperboard,
  FolderOpen,
  SlidersHorizontal,
  PanelsTopLeft,
  Upload,
  Download,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Maximize,
  Scissors,
  Trash2,
  Plus,
  Minus,
  AudioLines,
  Ticket,
  PanelRightClose,
  PanelRightOpen,
  Film,
  FilePlus2,
  Volume2,
  VolumeX,
  Disc3,
} from "lucide-react";
import { CreditsDrawer } from "./CreditsDrawer";
import { Inspector } from "./Inspector";
import { Session } from "./Session";
import { MediaBin } from "./MediaBin";
import { Monitor } from "./Monitor";
import { NodeRail } from "./NodeRail";
import {Music} from "./Music";
import { Timeline } from "./Timeline";
import { useEditor } from "./use-editor";
import { ShotPanel } from "./ShotPanel";
import { ExportPanel } from "./ExportPanel";
import { SongVideo } from "./SongVideo";
import { shouldReplaceStudioHistory, studioHref, studioViewFromLocation, type StudioView } from "@/lib/studio-history";
import "./studio.css";

const tabs = [
  ["Shot lab", Clapperboard],
  ["Media", FolderOpen],
  ["Adjust", SlidersHorizontal],
  ["Pipeline", PanelsTopLeft],
  ["Export", Download],
  ["Song", Disc3],
] as const;
export function Editor() {
  const api = useEditor();
  const [intro, setIntro] = useState(true);
  const [destination, setDestination] = useState<"editor"|"music"|"key"|"keyImage"|"image"|"video"|"ltx"|"export"|"song">("editor");
  const [watermark, setWatermark] = useState(false);
  const [draft, setDraft] = useState({ text: "", revision: 0 });
  const [panel, set] = useState(0),
    [focus, wide] = useState(false),
    [zoom, scale] = useState(1);
  const side = useRef<HTMLElement>(null);
  const monitor = useRef<HTMLDivElement>(null);
  function writeStudioHistory(view: StudioView, mode: "push" | "replace" = "push") {
    const next = studioHref(location.pathname, location.search, view === "song", location.hash);
    const current = location.pathname + location.search + location.hash;
    const state = { studioView: view };
    const currentView = studioViewFromLocation(location.search, history.state);
    if (shouldReplaceStudioHistory(mode, current, next, currentView, view)) history.replaceState(state, "", next);
    else history.pushState(state, "", next);
  }
  function applyStudioView(view: StudioView) {
    if (view === "home") {
      setIntro(true);
      setDestination("editor");
      window.scrollTo(0, 0);
      return;
    }
    setIntro(false);
    if (view === "song") {
      setDestination("song");
      set(5);
    } else {
      setDestination((current) => (current === "song" ? "editor" : current));
      set((current) => (current === 5 ? 0 : current));
    }
    window.scrollTo(0, 0);
  }
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get("music") === "1") {
      setIntro(false); setDestination("music"); set(6);
      requestAnimationFrame(()=>side.current?.scrollIntoView({block:"start"}));
    }
    if (params.get("song") === "1") {
      setIntro(false); setDestination("song"); set(5);
    }
    if (params.has("checkout") || params.get("editor") === "1") setIntro(false);
    const initial = studioViewFromLocation(location.search, history.state);
    writeStudioHistory(params.get("song") === "1" ? "song" : initial === "editor" ? "editor" : "home", "replace");
    const onPop = () => applyStudioView(studioViewFromLocation(location.search, history.state));
    window.addEventListener("popstate", onPop);
    fetch("/api/session", { cache: "no-store" }).then((r) => r.json()).then((info) => setWatermark(!!info.watermark)).catch(() => {});
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  function enter(mode: typeof destination, text = "") {
    setDraft(prev => ({text, revision: prev.revision + 1}));
    setIntro(false);
    setDestination(mode);
    window.scrollTo(0,0);
    writeStudioHistory(mode === "song" ? "song" : "editor");
    if (mode === "editor") { set(0); wide(false); }
    else open(mode === "song" ? 5 : mode === "music" ? 6 : mode === "export" ? 4 : 0);
  }
  function open(i: number) {
    set(i);
    wide(false);
    requestAnimationFrame(() => {
      if (side.current) side.current.scrollTop = 0;
      if (matchMedia("(max-width: 900px)").matches)
        side.current?.scrollIntoView({
          behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
          block: "start",
        });
    });
  }
  const clips = api.videoClips;
  const position = clips.findIndex((c) => api.time < c.end);
  const step = (direction: number) => {
    const current = position < 0 ? clips.length - 1 : position;
    const next =
      clips[direction < 0 && api.time > clips[current]?.start + 0.1 ? current : Math.max(0, current + direction)];
    api.seek(next?.start ?? api.programDuration, true);
    if (next) api.setSelectedId(next.id);
  };
  const duration = formatTimecode(api.programDuration).slice(3);
  const songMode = !intro && (destination === "song" || panel === 5);
  return (
    <>
    {intro && <StartHere api={api} enter={enter}/>}
    <div style={intro ? {display: "none"} : undefined} className={"studio bay" + (focus ? " focus" : "")}>
      <header className="sign">
        <div className="identity">
          <a
            aria-label="DollarGIF"
            href="https://dollargif.com"
            className="word"
            target="_blank"
            rel="noreferrer"
          >
            dollar<i>gif</i>
          </a>
          <button aria-label="Start" disabled={!!api.busy} onClick={() => {
            if (api.playing) api.togglePlay();
            setDraft(prev => ({ ...prev, text: "" }));
            setIntro(true);
            writeStudioHistory("home");
            window.scrollTo(0,0);
          }}><ArrowLeft size={14}/><span> Studio home</span></button>
        </div>
        <div className="sign-actions">
          <a className="docs-entry" href="/docs" target="_blank" rel="noreferrer" aria-label="Studio docs">
            <BookOpen size={18} />
            <span>Docs</span>
          </a>
          {!intro && <Session />}
          <button onClick={() => api.fileRef.current?.click()} disabled={!!api.busy} aria-label="Import media">
            <Upload />
            <span>Import</span>
          </button>
          {destination !== "song" && panel !== 5 && (
            <button className="primary" aria-label="Export" onClick={() => open(4)}>
              <Download />
              Export
            </button>
          )}
        </div>
      </header>
      <main className="cutroom songcut" hidden={!songMode}>
        <nav className="toolrail" aria-label="Editor panels">
          {tabs.map(([name, Icon], i) => (
            <button key={name} aria-pressed={i === 5} onClick={() => { setDestination(i === 5 ? "song" : "editor"); writeStudioHistory(i === 5 ? "song" : "editor"); open(i); }}>
              <Icon />
              {name}
            </button>
          ))}
        </nav>
        <SongVideo watermark={watermark} active={songMode} />
      </main>
      {!songMode && (
      <>
      <main className="cutroom">
        <nav className="toolrail" aria-label="Editor panels">
          {tabs.map(([name, Icon], i) => (
            <button key={name} aria-pressed={!focus && i === panel} onClick={() => { if (i === 5) { setDestination("song"); writeStudioHistory("song"); } else { writeStudioHistory("editor"); } open(i); }}>
              <Icon />
              {name}
            </button>
          ))}
          <button
            className="fresh"
            disabled={!!api.busy}
            onClick={() => {
              if (!api.assets.length || confirm("Start a new reel? Unsaved edits will be cleared.")) {
                api.clearProject();
                open(1);
              }
            }}
          >
            <FilePlus2 />
            New reel
          </button>
        </nav>
        <div className="screen" ref={monitor}>
          <div className="reelbar">
            <Film size={18} />
            <input
              aria-label="Reel name"
              value={api.projectName}
              maxLength={48}
              onChange={(e) => api.setProjectName(e.target.value)}
            />
            {api.demo && <span className="sample">Demo</span>}
            <select
              aria-label="Frame shape"
              value={api.aspect}
              onChange={(e) => api.setAspect(e.target.value as AspectId)}
            >
              {["16:9", "9:16", "1:1"].map((a) => (
                <option key={a}>{a}</option>
              ))}
            </select>
            <select
              aria-label="Frame rate"
              value={api.fps}
              onChange={(e) => api.setFps(+e.target.value as 30 | 60)}
            >
              <option value={30}>30 fps</option>
              <option value={60}>60 fps</option>
            </select>
            <button className="expand" aria-label="Toggle wide preview" onClick={() => wide(!focus)}>
              {focus ? <PanelRightOpen /> : <PanelRightClose />}
            </button>
          </div>
          <Monitor api={api} />
          <div className="playbar">
            <div className="clock">
              <strong>{formatTimecode(api.time).slice(3)}</strong>
              <span> / {duration}</span>
            </div>
            <div className="commands">
              <button aria-label="Previous shot" onClick={() => step(-1)}>
                <SkipBack />
              </button>
              <button
                className="roll"
                data-testid="play"
                aria-label={api.playing ? "Pause" : "Play"}
                onClick={api.togglePlay}
                disabled={!api.programDuration}
              >
                {api.playing ? <Pause /> : <Play />}
              </button>
              <button aria-label="Next shot" onClick={() => step(1)}>
                <SkipForward />
              </button>
            </div>
            <div className="viewctl">
              <button aria-label={api.muted ? "Unmute" : "Mute"} onClick={api.toggleMute}>
                {api.muted ? <VolumeX /> : <Volume2 />}
              </button>
              <button
                aria-label="Full screen"
                onClick={() => {
                  if (document.fullscreenElement) void document.exitFullscreen();
                  else if (monitor.current?.requestFullscreen)
                    void monitor.current.requestFullscreen().catch(() => wide(true));
                  else wide(!focus);
                }}
              >
                <Maximize />
              </button>
            </div>
          </div>
        </div>
        <aside className="rightside" ref={side} hidden={focus}>
          <button className="return-monitor" onClick={()=>monitor.current?.scrollIntoView({block:"start"})}>
            <ArrowLeft size={16}/> Back to timeline
          </button>
          <div className="pane" hidden={panel !== 0}>
            <ShotPanel key={destination + draft.revision} initialPrompt={draft.text} api={api} open={open} active={!intro && panel === 0}
              personalKey={destination === "key" || destination === "keyImage"}
              initialMode={destination === "keyImage" || destination === "image" ? "image" : destination === "key" ? "video" : destination === "ltx" || destination === "video" ? destination : undefined} />
          </div>
          <div className="pane" hidden={panel !== 1}>
            <MediaBin api={api} />
          </div>
          <div className="pane" hidden={panel !== 2 && panel !== 3}>
            {panel === 3 && (
              <>
                <h2>Pipeline</h2>
                <NodeRail api={api} />
                <button
                  className="btn btn-cyan"
                  data-testid="dry-run"
                  onClick={() => void api.runJob("dry-run")}
                  disabled={!clips.length || !!api.busy}
                >
                  Estimate reel · Free
                </button>
              </>
            )}
            <Inspector api={api} adjust={panel === 2} music={()=>open(6)} />
          </div>
          <div className="pane" hidden={panel !== 4}>
            <h2>Export</h2>
            <ExportPanel key={destination} api={api} videoFirst />
          </div>
          {panel===6 && <div className="pane"><Music key={api.selectedId} api={api} done={()=>open(2)}/></div>}
        </aside>
      </main>
      {panel !== 5 && <section className="strip" aria-label="Magnetic timeline">
        <div className="stripbar">
          <h2>Timeline</h2>
          <span className="num">{clips.length} shots</span>
          <button
            onClick={api.splitAtPlayhead}
            disabled={!api.selection}
            aria-label="Split clip"
          >
            <Scissors />
            <span>Split</span>
          </button>
          <button onClick={api.deleteSelected} disabled={!api.selection} aria-label="Remove clip">
            <Trash2 />
          </button>
          <button className="quota" data-testid="credits-pill" onClick={() => api.setCreditsOpen(true)}>
            <Ticket />
            {api.creditView?.owner
              ? "Owner access"
              : api.creditView
                ? "My balance"
                : "Free Launch Crew"}
          </button>
          <div className="zoom">
            <button aria-label="Zoom out" disabled={zoom <= 1} onClick={() => scale(zoom - 0.5)}>
              <Minus />
            </button>
            <input
              aria-label="Timeline zoom"
              type="range"
              min="1"
              max="5"
              step=".5"
              value={zoom}
              onChange={(e) => scale(+e.target.value)}
            />
            <button aria-label="Zoom in" disabled={zoom >= 5} onClick={() => scale(zoom + 0.5)}>
              <Plus />
            </button>
          </div>
        </div>
        <Timeline api={api} zoom={zoom} edit={()=>open(2)} />
        <div className="foot">
          <button className="makeMusic" onClick={()=>open(6)}><AudioLines size={15}/> Make music</button>
          <span role="status">{api.status}</span>
          <span>Select a clip to edit · Drag the edges to trim</span>
        </div>
      </section>}
      </>
      )}
      <CreditsDrawer api={api} />
      <div ref={api.sinkRef} className="media-sink" />
    </div>
    </>
  );
}
