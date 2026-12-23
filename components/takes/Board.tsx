"use client";
import { PRACTICE_SHOTS } from "@/lib/practice";
import { useEffect, useRef, useState } from "react";
import {
  Upload,
  Play,
  Pause,
  Bookmark,
  Download,
  ArrowRight,
  SlidersHorizontal,
  RotateCcw,
  ScanLine,
  X,
  FileVideo2,
  ArrowUpRight,
} from "lucide-react";
import {
  portable,
  findMoments,
  makePlans,
  arc,
  direct,
  duration,
  trim,
  FPS,
  type Plan,
  type Moment,
  formats,
} from "../../lib/takes";
import { paint, sample, type Frame, type Look } from "./media";
import { encodeLoopingGif } from "../../engine/gif";
import "./takes.css";
const blank: Look = { pin: null, title: "", caption: "", accent: "#ffdf63", shape: "16:9" };
const commands = [
  "Cut 0.3s before every crash and let the last one play out",
  "Trim all dead air",
  "Zoom 120% on impact",
  "Make it loop seamlessly",
];
const sec = (n: number) => n.toFixed(2) + "s";
const key = "dollargif.takes.v1";
function save(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 15000);
}
type Style = { pace: number; accent: string; shape: Look["shape"]; winner: number; formula: string };
const base: Style = { pace: 1, accent: blank.accent, shape: "16:9", winner: 0, formula: "" };
function parseStyle(raw: string): Style {
  const s = JSON.parse(raw);
  if (
    ![0.75, 1, 1.25].includes(s.pace) ||
    !["16:9", "9:16", "1:1"].includes(s.shape) ||
    !/^#[\da-f]{6}$/i.test(s.accent) ||
    !Number.isInteger(s.winner) ||
    !formats[s.winner] ||
    typeof s.formula !== "string" ||
    s.formula.length > 200
  )
    throw Error("Select a Studio style file.");
  return { winner: s.winner, pace: s.pace, shape: s.shape, accent: s.accent, formula: portable(s.formula) };
}
function Tile({
  f,
  plan,
  index,
  look,
  active,
  offset = 0,
}: {
  f: Frame[];
  plan: Plan;
  index: number;
  look: Look;
  active: boolean;
  offset?: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const start = performance.now();
    const tick = () => {
      if (!document.hidden)
        paint(canvas, f, plan, index, active ? (performance.now() - start) / 1000 + offset : offset, look);
    };
    tick();
    if (!active || index === 5) return;
    const clock = setInterval(tick, 1000 / FPS);
    return () => clearInterval(clock);
  }, [f, look, index, plan, active, offset]);
  return <canvas aria-label={plan.name + " preview"} ref={ref} />;
}
export default function Board({ practice, initialChoice, initialFrames, initialFile, onExit, exitLabel = "Editor", transferLabel, transfer }: {
  practice?: boolean;
  initialChoice?: number;
  initialFrames?: Frame[];
  initialFile?: File;
  exitLabel?: string;
  onExit?: () => void;
  transferLabel?: string;
  transfer?: (file: File, beats: Plan["beats"]) => Promise<void>;
} = {}) {
  const [sourceFile, rememberFile] = useState<File>();
  const [frames, setFrames] = useState<Frame[]>([]),
    [plans, setPlans] = useState<Plan[]>([]),
    [hits, setHits] = useState<Moment[]>([]),
    [selected, pick] = useState(0),
    [beat, focus] = useState(0);
  const [playing, play] = useState(false),
    [hover, inspect] = useState(-1),
    [look, update] = useState(blank),
    [name, title] = useState("Pacific Drift"),
    [hint, say] = useState(""),
    [loading, load] = useState("Loading sample…"),
    [command, type] = useState(""),
    [style, change] = useState(base),
    [open, show] = useState(false),
    [undo, remember] = useState<Plan | null>(null),
    [formula, tag] = useState(""),
    [sampleMode, demo] = useState(true),
    [elapsed, measure] = useState(0);
  const [library, setLibrary] = useState("");
  const [presets, setPresets] = useState<{name:string; style:Style}[]>([]);
  const [presetName, setPresetName] = useState("");
  useEffect(() => {
    if (!open) return;
    let active = true;
    setLibrary("");
    setPresets([]);
    setPresetName("");
    fetch("/api/credits", { cache:"no-store" }).then(r=>r.ok?r.json():null).then(account=>{
      if(!active || !(account?.owner || ["creator","pro"].includes(account?.allowance?.plan))) return;
      const scope = key + ".library." + account.workspaceId;
      const rows = JSON.parse(localStorage.getItem(scope) || "[]");
      setPresets(rows.map((row:{name:string;style:Style})=>({
        name:String(row.name),style:parseStyle(JSON.stringify(row.style))
      })));
      setLibrary(scope);
    }).catch(()=>{});
    return ()=>{ active=false; };
  },[open]);
  const input = useRef<HTMLInputElement>(null),
    panel = useRef<HTMLElement>(null),
    started = useRef(false),
    version = useRef(0);
  const d = frames.length / FPS,
    plan = plans[selected],
    b = plan?.beats[beat],
    story = arc(frames, hits);
  function select(i: number, scroll = false) {
    pick(i);
    focus(0);
    play(false);
    say("");
    remember(null);
    tag("");
    if (scroll && matchMedia("(max-width:950px)").matches)
      panel.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }
  async function analyze(file?: File, settings = style, cached?: Frame[], choice?:number) {
    const turn = ++version.current;
    const t = performance.now();
    let url = "";
    play(false);
    load("Scanning…");
    say("");
    try {
      const isDemo = !file;
      if (!file && !cached) {
        const response = await fetch(practice ? PRACTICE_SHOTS[2].url : "/reel/pacific-drift-12.mp4");
        if (!response.ok) throw Error("Could not load Pacific Drift. Please try again.");
        file = new File([await response.blob()], practice ? "Whitewater.webm" : "Pacific Drift.mp4", {type:practice ? "video/webm" : "video/mp4"});
      }
      let f: Frame[] = [];
      if (file) {
        if (file.size > 150 * 1024 * 1024) throw Error("Use a local file under 150 MB.");
        url = URL.createObjectURL(file);
        f = await sample(url, file, (p) => {
          if (turn === version.current) load("Scanning " + Math.round(p * 100) + "%");
        });
      } else if(cached) {
        f=cached;
      }
      if (turn !== version.current) return;
      const h = findMoments(f),
        all = makePlans(f, h, settings.pace);
      let applied = settings.formula;
      if (applied && settings.winner !== 5)
        try {
          all[settings.winner] = direct(applied, all[settings.winner], f, h);
        } catch {
          applied = "";
        }
      setFrames(f);
      setPlans(all);
      setHits(h);
      title(file?.name || "Pacific Drift");
      demo(isDemo);
      rememberFile(file);
      update({
        ...blank,
        shape: settings.shape,
        accent: settings.accent,
        ...(isDemo ? { title: "Pacific Drift", caption: "Last light on the Pacific" } : {}),
      });
      select(choice ?? settings.winner);
      type("");
      tag(applied);
      if (settings.formula && !applied) say("This direction does not fit the clip. Showing the default cut.");
      measure((performance.now() - t) / 1000);
    } catch (e) {
      say((e as Error).message);
    } finally {
      if (url) URL.revokeObjectURL(url);
      if (turn === version.current) load("");
    }
  }
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    let saved = base;
    try {
      saved = parseStyle(localStorage.getItem(key) || "null");
    } catch {}
    change(saved);
    void analyze(initialFile, saved, initialFrames, initialChoice);
    // The practice reel loads once. Changing a preference must not discard edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  function replace(next: Plan) {
    remember(plan);
    setPlans(plans.map((p, i) => (i === selected ? next : p)));
    focus(0);
    play(true);
    say("");
    tag("");
  }
  function apply(text: string) {
    try {
      replace(direct(text, plan, frames, hits));
      tag(portable(text));
      say(/crash/i.test(text) ? "Using impact candidates. Check each event." : "Updated this take only.");
    } catch (e) {
      say((e as Error).message);
    }
  }
  function nudge(side: "start" | "end", delta: number) {
    const edits = plan.beats.map((o, i) => (i === beat ? trim(o, side, delta, d) : o));
    if (selected === 2 && (duration(edits) < 2 || duration(edits) > 5))
      return say("Keep a reply loop between 2 and 5 seconds.");
    replace({ ...plan, beats: edits });
    focus(beat);
  }
  async function downloadPreview() {
    load("Saving your cut…");
    play(false);
    try {
      const {previewVideo}=await import("./video");
      const {blob,ext}=await previewVideo(frames,plan,selected,look);
      save(blob,plan.name.replaceAll(" ","_")+"."+ext);
      say("Saved the silent "+ext.toUpperCase()+" preview with your edits.");
    } catch {
      say("Video encoding failed in this browser. Try Download GIF instead.");
    } finally {
      load("");
    }
  }
  async function exportTake() {
    const c = document.createElement("canvas");
    const slug = plan.name.replaceAll(" ", "_");
    if (selected === 5) {
      paint(c, frames, plan, selected, 0, look);
      c.toBlob((blob) => blob && save(blob, slug + ".png"));
      return;
    }
    load("Preparing preview…");
    play(false);
    try {
      const imgs: Uint8ClampedArray[] = [];
      for (let j = 0; j < Math.round(duration(plan.beats) * FPS); j++) {
        paint(c, frames, plan, selected, j / FPS, look);
        imgs.push(c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data);
        if (j % 8 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
      }
      const bytes = encodeLoopingGif(imgs, c.width, c.height, 1000 / FPS);
      save(new Blob([new Uint8Array(bytes)], { type: "image/gif" }), slug + ".gif");
    } catch {
      say("Export failed. Shorten the take and retry.");
    } finally {
      load("");
    }
  }
  const settings = { ...style, winner: selected, accent: look.accent, shape: look.shape, formula };
  const offset = plan ? duration(plan.beats.slice(0, beat)) : 0;
  const titleReason =
    plan && selected === 1 && story.length ? story.length + " try arc candidate" : b?.reason;
  return (
    <div
      className="creator"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.stopPropagation();
        e.preventDefault();
        const file = e.dataTransfer.files[0];
        if (file && !loading) void analyze(file);
      }}
    >
      <header>
        {onExit ? <button onClick={onExit} aria-label={"Return to "+exitLabel.toLowerCase()}><X size={16} /> {exitLabel}</button> : <a className="brand" target="_blank" rel="noreferrer" href="https://dollargif.com">
          dollar<i>gif</i>
        </a>}
        {!onExit && <span>STUDIO</span>}
        <div className="source">
          <FileVideo2 size={16} />
          <strong>{name}</strong>
          {sampleMode && <em>Sample</em>}
        </div>
        <button onClick={() => show(true)} disabled={!plan}>
          <SlidersHorizontal />
          Darkroom
        </button>
        <button className="import" onClick={() => input.current?.click()} disabled={!!loading}>
          <Upload /> Add clip
        </button>
        <input
          hidden
          type="file"
          ref={input}
          accept="video/*"
          aria-label="Local clip"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void analyze(file);
            e.target.value = "";
          }}
        />
      </header>
      {loading && (
        <div className="working" role="status">
          {loading}
        </div>
      )}
      {!loading && hint && !plan && <div className="working">{hint}</div>}
      {plan && (
        <main>
          <section className="sheet">
            <div className="sheetheading">
              <div>
                <small>01 / PICK A CUT OR COVER</small>
                <h1>Six takes</h1>
              </div>
              <div className="local">
                <span /> Local previews · 0 credits
                <br />
                <i>
                  {d.toFixed(1)}s source · {elapsed.toFixed(1)}s scan
                </i>
              </div>
            </div>
            <p style={{color:"#c5c7d2",lineHeight:1.5,margin:"8px 0 16px"}}>
              {transfer && sourceFile ? "Download any cut as a silent video or GIF. For original audio, move the timing to the editor. Poster saves as PNG." : "Pick a cut to save a silent video or GIF. Choose Poster for a PNG. All downloads are free."}
            </p>
            <div className="tiles">
              {plans.map((p, i) => {
                const still =
                  i === 5
                    ? 0
                    : Math.min(
                        duration(p.beats) - 0.01,
                        i === 1
                          ? 0.08
                          : i === 0
                            ? 0.5
                            : i === 2
                              ? 0.85
                              : i === 3
                                ? 0.8
                                : duration(p.beats) * 0.22,
                      );
                return (
                  <button
                    key={i}
                    aria-pressed={selected === i}
                    onClick={() => select(i, true)}
                    onMouseEnter={() => inspect(i)}
                    onMouseLeave={() => inspect(-1)}
                    onFocus={() => inspect(i)}
                    onBlur={() => inspect(-1)}
                  >
                    <div className="still">
                      <Tile
                        f={frames}
                        plan={p}
                        look={look}
                        index={i}
                        active={hover === i || (playing && selected === i)}
                        offset={hover === i || (playing && selected === i) ? 0 : still}
                      />
                      <span className="number">0{i + 1}</span>
                      <span className="time">
                        {i === 5 ? "PNG" : i === 4 && !look.caption ? "Add words" : sec(duration(p.beats))}
                      </span>
                      {i === 1 && (
                        <div className="ticks">
                          {p.beats.map((q, j) => (
                            <i style={{ flex: q.end - q.start }} key={j} />
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="label">
                      <strong>{p.name}</strong>
                      <small>{p.goal}</small>
                      <ArrowUpRight />
                    </div>
                  </button>
                );
              })}
            </div>
            <section className="moments">
              <div className="row">
                <h2>Moment Finder</h2>
                <small>{story.length ? story.length + " try arc candidate" : hits.length + " peaks"}</small>
              </div>
              <div className="signal">
                {frames.map((q, i) => (
                  <i key={i} style={{ height: Math.min(100, 5 + q.motion * 880 + q.audio * 300) + "%" }} />
                ))}
                {hits.map((h, i) => (
                  <b key={i} style={{ left: (100 * h.peak) / d + "%" }} />
                ))}
              </div>
              <div className="reasons">
                {hits.slice(0, 3).map((h, i) => (
                  <button
                    key={i}
                    onClick={() => {
                      const adjusted = makePlans(frames, [h, ...hits.filter((o) => o !== h)], style.pace);
                      select(0, true);
                      setPlans(plans.map((p, k) => (k === 0 ? adjusted[0] : p)));
                      say("Opened this moment as the cold open.");
                    }}
                  >
                    <small>{sec(h.peak)}</small>
                    <strong>{h.reason}</strong>
                    <span>
                      Hook {Math.round(100 * h.hook)} · Audio {Math.round(h.reaction * 100)} · End{" "}
                      {Math.round(h.payoff * 100)}
                    </span>
                  </button>
                ))}
              </div>
            </section>
            <footer>
              Local study · Drop a 2 to 30 second clip anywhere. Preview GIFs are silent.{" "}
              {sampleMode ? practice ? "Practice footage." : "Generated with Muse Video 2." : ""}
            </footer>
          </section>
          <aside ref={panel}>
            <div className="row">
              <small>02 / PREVIEW AND SAVE</small>
              <button
                className="quiet"
                disabled={!undo}
                onClick={() => {
                  if (undo) replace(undo);
                  remember(null);
                }}
              >
                <RotateCcw />
                Undo
              </button>
            </div>
            <div className="row">
              <h2>{plan.name}</h2>
              <span className="index">0{selected + 1} / 06</span>
            </div>
            <div className="monitor">
              <Tile f={frames} plan={plan} index={selected} look={look} active={playing} offset={offset} />
              {selected !== 5 && (
                <button aria-label={playing ? "Pause" : "Play cut"} onClick={() => play(!playing)}>
                  {playing ? <Pause /> : <Play fill="currentColor" />}
                </button>
              )}
            </div>
            {selected !== 5 && <>
              <button className="save" disabled={!!loading} onClick={()=>void downloadPreview()}>
                <Download size={16}/> Download preview video · Free
              </button>
              <small>Silent MP4 or WebM · Keeps framing, effects and captions</small>
            </>}
            {transfer && sourceFile && selected !== 5 && (
              <>
                <button className="secondary-export" disabled={!!loading} onClick={async () => {
                  load("Opening timeline…");
                  try { await transfer(sourceFile, plan.beats); }
                  catch { say("Could not open the cut. Your preview is still here."); }
                  finally { load(""); }
                }}>{transferLabel} <ArrowUpRight size={16} /></button>
                <small>Transfers timing and source audio only. Preview effects stay here.</small>
              </>
            )}
            <div className="actions">
              <button className={transfer && sourceFile && selected !== 5 ? "secondary-export" : "save"} disabled={!!loading} onClick={() => void exportTake()}>
                <Download />
                Download {selected === 5 ? "PNG" : "GIF"} · Free
              </button>
              <button
                onClick={() =>
                  save(
                    new Blob([JSON.stringify({ version: 1, plan, look }, null, 2)], {
                      type: "application/json",
                    }),
                    "edit.json",
                  )
                }
              >
                Save cut list
              </button>
            </div>
            <div className="row info">
              <span>
                <ScanLine />
                {titleReason}
              </span>
              <small>{selected === 5 ? "Frame " + sec(b.start) : sec(duration(plan.beats))}</small>
            </div>
            {selected === 5 ? (
              <label>
                Poster title
                <input
                  value={look.title}
                  maxLength={38}
                  placeholder="Optional headline"
                  onChange={(e) => update({ ...look, title: e.target.value })}
                />
              </label>
            ) : (
              <>
                {selected === 4 && (
                  <label>
                    Editorial words · timed evenly
                    <input
                      value={look.caption}
                      placeholder="Add your own words"
                      maxLength={200}
                      onChange={(e) => update({ ...look, caption: e.target.value })}
                    />
                  </label>
                )}
                {selected === 3 && (
                  <label>
                    Motion track · fit when uncertain
                    <input
                      type="range"
                      aria-label="Pin horizontal focus"
                      min="0"
                      max="1"
                      step=".01"
                      value={look.pin ?? 0.5}
                      onChange={(e) => update({ ...look, pin: +e.target.value })}
                    />
                    <button className="quiet" onClick={() => update({ ...look, pin: null })}>
                      {look.pin === null ? "Automatic" : "Reset manual pin"}
                    </button>
                  </label>
                )}
                <div className="beats">
                  {plan.beats.map((o, i) => (
                    <button
                      key={i}
                      onClick={() => {
                        focus(i);
                        play(false);
                      }}
                      aria-pressed={i === beat}
                    >
                      Beat {i + 1}
                    </button>
                  ))}
                </div>
                <div className="trims">
                  {(["start", "end"] as const).map((side) => (
                    <div key={side}>
                      <small>
                        {side} · {sec(b[side])}
                      </small>
                      <div>
                        {[-1.5, 1.5].map((n) => (
                          <button key={n} aria-label={side + " " + n} onClick={() => nudge(side, n)}>
                            {n > 0 ? "+" : ""}
                            {n}s
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    apply(command);
                  }}
                >
                  <input
                    aria-label="Direction"
                    placeholder="Zoom 120% on impact"
                    value={command}
                    onChange={(e) => type(e.target.value)}
                    maxLength={200}
                  />
                  <button aria-label="Apply direction">
                    <ArrowRight />
                  </button>
                </form>
                <div className="chips">
                  {commands.map((s, i) => (
                    <button
                      key={s}
                      title={s}
                      onClick={() => {
                        type(s);
                        apply(s);
                      }}
                    >
                      {["Cut to peaks", "Trim silence", "Zoom 120%", "Loop"][i]}
                    </button>
                  ))}
                </div>
              </>
            )}
            {hint && (
              <div role="status" className="hint">
                {hint}
              </div>
            )}
            <button className="preset" onClick={() => show(true)}>
              <Bookmark /> Remember this take
            </button>
          </aside>
        </main>
      )}
      {open && (
        <div className="veil">
          <section role="dialog" aria-label="Personal Darkroom" aria-modal="true">
            <div className="row">
              <h2>Personal Darkroom</h2>
              <button aria-label="Close" onClick={() => show(false)}>
                <X />
              </button>
            </div>
            <p>
              Save the format, pacing, shape, caption color and last direction on this device. Your footage
              and words stay out of the preset.
            </p>
            {library && <>
              <label>Save a named style
                <input placeholder="Friday highlights" maxLength={48} value={presetName} onChange={e=>setPresetName(e.target.value)} />
              </label>
              {presets.map(row=><div className="row" key={row.name}>
                <button onClick={()=>{
                  change(row.style);
                  show(false);
                  say(row.name+" will apply to the next clip you add.");
                }}>{row.name} · Use on next clip</button>
                <button aria-label={"Delete "+row.name} onClick={()=>{
                  try {
                    const next=presets.filter(p=>p.name!==row.name);
                    localStorage.setItem(library,JSON.stringify(next));
                    setPresets(next);
                  } catch {say("Could not delete the style on this device.");}
                }}>Delete</button>
              </div>)}
            </>}
            <label>
              Montage pacing
              <select value={style.pace} onChange={(e) => change({ ...style, pace: +e.target.value })}>
                <option value=".75">Fast</option>
                <option value="1">Natural</option>
                <option value="1.25">Relaxed</option>
              </select>
            </label>
            <label>
              Frame shape
              <select
                value={look.shape}
                onChange={(e) => update({ ...look, shape: e.target.value as Look["shape"] })}
              >
                {["16:9", "1:1", "9:16"].map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
            </label>
            <label>
              Word highlight
              <input
                type="color"
                value={look.accent}
                onChange={(e) => update({ ...look, accent: e.target.value })}
              />
            </label>
            <button
              className="save"
              onClick={() => {
                show(false);
                try {
                  if(library && presetName.trim()){
                    const name=presetName.trim();
                    const next=[{name,style:settings},...presets.filter(p=>p.name!==name)];
                    localStorage.setItem(library,JSON.stringify(next));
                    setPresets(next);
                  }
                  localStorage.setItem(key, JSON.stringify(settings));
                  change(settings);
                  say("Saved for your next clip.");
                } catch {
                  say("Storage blocked. Download a style file instead.");
                }
              }}
            >
              <Bookmark />
              {library && presetName.trim() ? "Save style and set as favorite" : "Save "+plan.name+" as my favorite"}
            </button>
            <button
              onClick={() =>
                save(
                  new Blob([JSON.stringify(settings)], { type: "application/json" }),
                  "DollarGIF.style.json",
                )
              }
            >
              <Download />
              Download style
            </button>
            <label>
              Apply a style file to the next clip
              <input
                type="file"
                accept=".json"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  show(false);
                  try {
                    if (file.size > 8192) throw Error();
                    change(parseStyle(await file.text()));
                    say("Style loaded. Add a new clip to try it.");
                  } catch {
                    say("Select a valid Studio style file.");
                  }
                }}
              />
            </label>
          </section>
        </div>
      )}
    </div>
  );
}
