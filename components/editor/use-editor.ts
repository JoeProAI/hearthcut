"use client";

import {rate as musicRate,type compose} from "@/engine/score";

import { PRACTICE_SHOTS } from "@/lib/practice";
import { paintFramed, paintIdle, type Picture } from "@/engine/frame";
import { encodeLoopingGif } from "@/engine/gif";
import { paintRecipe } from "@/engine/recipes";
import type { RecipeId } from "@/engine/recipes";
import { detectBeats, waveformPeaks } from "@/lib/beats";
import { quoteJob, type CreditPack, type Entitlements, type JobQuote } from "@/lib/billing";
import { estimateJob } from "@/lib/estimate";
import { GIF_DELAY_MS, GIF_FPS, clampGifSlice, gifFfmpegScript, gifFrameSize } from "@/lib/gif-script";
import { deliverySize } from "@/lib/plan";
import { DEFAULT_MODEL_PICKS, STAGES } from "@/lib/models";
import { applyTemplateClips, templateById } from "@/lib/templates";
import {
  captureIndex,
  normalizeEffects,
  transitionAt,
  createId,
  layoutTrack,
  moveClip,
  removeClip,
  reorderClip,
  splitAtTime,
  trackDuration,
  trimClip,
} from "@/lib/timeline";
import type { Clip, ClipEffects, LaidClip } from "@/lib/timeline";
import type { AspectId, JobManifest, JobRecord, ModelPicks, StageId } from "@/lib/types";
import { useEffect, useMemo, useRef, useState } from "react";

export interface Asset {
  id: string;
  name: string;
  kind: "video" | "audio";
  duration: number;
  width: number;
  height: number;
  file?: File;
  recipe?: RecipeId;
  url?: string;
}

interface Transport {
  time: number;
  playing: boolean;
  rate: number;
}

const INITIAL_STAGES = STAGES.map((stage) => ({ id: stage.id, enabled: false }));

export interface CreditView {
  allowance?: ReturnType<typeof import("@/lib/offers").allowance>;
  owner?: boolean;
  credits: number;
  starterCredits: number;
  entitlements: Entitlements;
  stripe: boolean;
  simulated?: boolean;
  packs: CreditPack[];
  ledger: { id: string; kind: string; credits: number; note: string; at: string }[];
}

export interface TestCheckout {
  sessionId: string;
  packName: string;
  priceUsd: number;
  credits: number;
}

function typingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT" ||
    target.isContentEditable
  );
}

function pieceAt(clips: Clip[], time: number): string | null {
  const laid = layoutTrack(clips);
  return laid.find((clip) => time >= clip.start && time <= clip.end)?.id ?? laid[0]?.id ?? null;
}

function clipAt(clips: ReturnType<typeof layoutTrack>, time: number) {
  if (clips.length === 0) return null;
  const hit = clips.find((clip) => time >= clip.start && time < clip.end);
  if (hit) return hit;
  const last = clips[clips.length - 1];
  if (time >= last.end - 0.05) return last;
  return null;
}

function previewScale(aspect: AspectId): number {
  if (aspect === "9:16") return 0.4;
  return 2 / 3;
}

export function useEditor(practice = false) {
  const [projectName, setProjectName] = useState("Untitled Reel");
  const [aspect, setAspectState] = useState<AspectId>("16:9");
  const [fps, setFps] = useState<30 | 60>(30);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [videoClips, setVideoClips] = useState<Clip[]>([]);
  const [audioClips, setAudioClips] = useState<Clip[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [stages, setStages] = useState(INITIAL_STAGES);
  const [captionText, setCaptionText] = useState("");
  const [guides, setGuides] = useState(true);
  const [contactSheet, setContactSheet] = useState(false);
  const [coverFrame, setCoverFrame] = useState(true);
  const [status, setStatus] = useState("BAY IS EMPTY");
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(1);
  const [time, setTime] = useState(0);
  const [beatsByAsset, setBeatsByAsset] = useState<Record<string, number[]>>({});
  const [peaksByAsset, setPeaksByAsset] = useState<Record<string, number[]>>({});
  const [busy, setBusy] = useState<null | "demo" | "export" | "job">(null);
  const [exportProgress, setExportProgress] = useState(0);
  const [job, setJob] = useState<JobRecord | null>(null);
  const [jobError, setJobError] = useState("");
  const [registry, setRegistry] = useState<"loading" | "live" | "offline">("loading");
  const [daytonaConfigured, setDaytonaConfigured] = useState(false);
  const [creditCapUsd, setCreditCapUsd] = useState(5);
  const [capOverride, setCapOverride] = useState<number | null>(null);
  const [meter, setMeter] = useState(0);
  const [modelPicks, setModelPicks] = useState<ModelPicks>(DEFAULT_MODEL_PICKS);
  const [delivery, setDelivery] = useState<"1080" | "2160">("1080");
  const [batchJob, setBatchJob] = useState(false);
  const [comfyImport, setComfyImport] = useState("");
  const [creditsOpen, setCreditsOpen] = useState(false);
  const [creditView, setCreditView] = useState<CreditView | null>(null);
  const [testCheckout, setTestCheckout] = useState<TestCheckout | null>(null);

  const transport = useRef<Transport>({ time: 0, playing: false, rate: 1 });
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sinkRef = useRef<HTMLDivElement>(null);
  const buffers = useRef(new Map<string, AudioBuffer>());
  const videos = useRef(new Map<string, HTMLVideoElement>());
  const activeVideos = useRef(new Set<HTMLVideoElement>());
  const scratch = useRef<HTMLCanvasElement[]>([]);
  const audioCtx = useRef<AudioContext | null>(null);
  const [muted, setMuted] = useState(false);
  const master = useRef<GainNode | null>(null);
  const analyser = useRef<AnalyserNode | null>(null);
  const audioNodes = useRef<AudioBufferSourceNode[]>([]);
  const exportingRef = useRef(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const timelineBeats = useMemo(() => {
    const beats: number[] = [];
    for (const clip of layoutTrack(audioClips)) {
      for (const beat of beatsByAsset[clip.assetId] ?? []) {
        if (beat >= clip.inPoint && beat <= clip.outPoint) beats.push(clip.start + (beat - clip.inPoint));
      }
    }
    return beats;
  }, [audioClips, beatsByAsset]);

  const frameData = useMemo(() => ({
    assets, fps, videoClips, audioClips, aspect, stages, captionText, guides,
  }), [assets, fps, videoClips, audioClips, aspect, stages, captionText, guides]);
  const dataRef = useRef(frameData);
  dataRef.current = frameData;

  const activeCap = capOverride ?? creditCapUsd;
  const enabledStages = stages.filter((stage) => stage.enabled).map((stage) => stage.id);
  const videoDuration = trackDuration(videoClips);
  const programDuration = Math.max(videoDuration, trackDuration(audioClips));
  const estimate = useMemo(
    () => estimateJob(videoDuration, enabledStages, activeCap, modelPicks),
    [videoDuration, enabledStages, activeCap, modelPicks],
  );
  const quote: JobQuote = useMemo(
    () => quoteJob({ stages: enabledStages, picks: modelPicks, delivery }),
    [enabledStages, modelPicks, delivery],
  );

  function fonts() {
    const styles = getComputedStyle(document.body);
    const read = (name: string, fallback: string) => styles.getPropertyValue(name).trim() || fallback;
    return {
      display: read("--font-display", "sans-serif"),
      ui: read("--font-ui", "sans-serif"),
      mono: read("--font-mono", "monospace"),
    };
  }

  function scratchCanvas(slot: number) {
    if (!scratch.current[slot]) {
      const canvas = document.createElement("canvas");
      canvas.width = 540;
      canvas.height = 960;
      scratch.current[slot] = canvas;
    }
    return scratch.current[slot];
  }

  function ensureVideo(asset: Asset, slot: number): HTMLVideoElement | null {
    if (!asset.url) return null;
    const key = asset.id + ":" + slot;
    let video = videos.current.get(key);
    if (!video) {
      video = document.createElement("video");
      video.onerror = () => setStatus(`Could not load ${asset.name}. Check the file or try another clip.`);
      video.src = asset.url;
      video.muted = true;
      video.playsInline = true;
      video.preload = "auto";
      video.crossOrigin = "anonymous";
      sinkRef.current?.appendChild(video);
      videos.current.set(key, video);
    }
    return video;
  }

  function getAudio() {
    if (!audioCtx.current) {
      const context = new AudioContext();
      const node = context.createAnalyser();
      node.fftSize = 256;
      master.current = context.createGain();
      master.current.gain.value = muted ? 0 : 1;
      node.connect(master.current).connect(context.destination);
      audioCtx.current = context;
      analyser.current = node;
    }
    return audioCtx.current;
  }

  function stopAudio() {
    for (const node of audioNodes.current) {
      try {
        node.stop();
      } catch {
        /* already stopped */
      }
      node.disconnect();
    }
    audioNodes.current = [];
  }

  function startAudio(from: number) {
    if (transport.current.rate !== 1 || !transport.current.playing) return;
    const context = getAudio();
    void context.resume();
    stopAudio();
    const output = analyser.current;
    if (!output) return;
    const schedule = (buffer: AudioBuffer, clip: ReturnType<typeof layoutTrack>[number]) => {
      const delay = Math.max(0, clip.start - from);
      const offset = clip.inPoint + Math.max(0, from - clip.start);
      const remaining = clip.outPoint - offset;
      if (remaining <= 0.02) return;
      const source = context.createBufferSource();
      source.buffer = buffer;
      const gain = context.createGain();
      gain.gain.value = clip.volume;
      source.connect(gain);
      gain.connect(output);
      source.start(context.currentTime + delay, Math.max(0, offset), remaining);
      audioNodes.current.push(source);
    };
    for (const clip of layoutTrack(dataRef.current.audioClips)) {
      const buffer = buffers.current.get(clip.assetId);
      if (buffer) schedule(buffer, clip);
    }
    for (const clip of layoutTrack(dataRef.current.videoClips)) {
      const buffer = buffers.current.get(clip.assetId);
      if (buffer) schedule(buffer, clip);
    }
  }

  function releaseVideo() {
    activeVideos.current.forEach(video => video.pause());
    activeVideos.current.clear();
  }

  // Live playback and both export paths resolve the same frame pair. For a
  // dissolve, hold the incoming head before the cut and outgoing tail after it.
  function renderInto(canvas: HTMLCanvasElement, at: number, scale: number, recording = false) {
    const ctx = canvas.getContext("2d", { willReadFrequently: exportingRef.current && scale < 1 });
    if (!ctx) {
      if (exportingRef.current) throw Error("Canvas is unavailable.");
      setStatus("Preview is unavailable. Reload to try again.");
      return [];
    }
    const data = dataRef.current;
    const size = deliverySize(data.aspect);
    const width = Math.max(2, Math.round(size.w * scale));
    const height = Math.max(2, Math.round(size.h * scale));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const laid = layoutTrack(data.videoClips);
    const current = clipAt(laid, at);
    if (!current) {
      releaseVideo();
      paintIdle(ctx);
      return [];
    }
    const mix = transitionAt(laid, at);
    const dissolve = mix?.incoming.transitionIn === "crossfade" ? mix : null;
    const active = new Set<HTMLVideoElement>();
    const waiting: HTMLVideoElement[] = [];
    const offline = exportingRef.current && !recording;
    const rolling = recording || (!offline && transport.current.playing && transport.current.rate === 1);
    const frameFonts = fonts();

    function picture(clip: LaidClip, slot: number): Picture | undefined {
      const asset = data.assets.find(item => item.id === clip.assetId);
      if (!asset) return;
      const local = Math.min(clip.outPoint - 0.001, clip.inPoint + Math.max(0, at - clip.start));
      if (asset.recipe) {
        const plate = scratchCanvas(slot);
        paintRecipe(plate.getContext("2d")!, asset.recipe, local, frameFonts);
        return { source: plate, width: plate.width, height: plate.height, clip };
      }
      const video = ensureVideo(asset, laid.indexOf(clip) % 2);
      if (!video) return;
      active.add(video);
      const drift = Math.abs(video.currentTime - local);
      if (rolling && at >= clip.start && at < clip.end) {
        if (!video.seeking && (drift > (video.paused ? 0.025 : 0.15) || video.currentTime >= clip.outPoint))
          video.currentTime = local;
        if (video.paused && !video.ended) void video.play().catch(() => undefined);
      } else {
        if (!video.paused) video.pause();
        if (drift > 0.0005 && !video.seeking) video.currentTime = local;
      }
      if (video.readyState < 2 || video.seeking) waiting.push(video);
      if (video.readyState < 2) return;
      return { source: video, width: video.videoWidth, height: video.videoHeight, clip };
    }

    const base = picture(dissolve?.outgoing ?? current, 0);
    const incoming = dissolve ? picture(dissolve.incoming, 1) : undefined;
    activeVideos.current.forEach(video => { if (!active.has(video)) video.pause(); });
    activeVideos.current = active;

    // Prime the next decoder before the first visible frame, including cuts
    // between two trims from the same file.
    if (!offline && !dissolve) {
      const nextIndex = laid.indexOf(current) + 1;
      const next = laid[nextIndex];
      if (next && next.start - at < 1.25) {
        const asset = data.assets.find(item => item.id === next.assetId);
        const video = asset && ensureVideo(asset, nextIndex % 2);
        if (video && !video.seeking && Math.abs(video.currentTime - next.inPoint) > 0.001)
          video.currentTime = next.inPoint;
      }
    }
    // A decoder seeking back to the outgoing trim can briefly present the
    // *next* scene. Retain the previous composite until both pictures are ready.
    if (waiting.length && (offline || dissolve)) return waiting;
    if (!base && !incoming) {
      if (offline) throw Error("Could not read the source frame. Check the clip.");
      return waiting;
    }
    const caption = data.captionText.trim();
    paintFramed(ctx, base ?? incoming!, {
      blurFill: data.stages.some(stage => stage.id === "square-frame" && stage.enabled),
      caption: caption && at >= 0.35 && at <= Math.max(0.7, laid.at(-1)!.end - 0.2) ? caption : null,
      guides: data.guides && canvas === canvasRef.current,
      aspect: data.aspect,
      fonts: frameFonts,
      frame: Math.floor(at * data.fps + 1e-6),
    }, mix, base ? incoming : undefined);
    return waiting;
  }

  function publishTime(next: number) {
    transport.current.time = next;
    setTime(next);
  }

  function programLength() {
    const data = dataRef.current;
    return Math.max(trackDuration(data.videoClips), trackDuration(data.audioClips));
  }

  function pause() {
    transport.current.playing = false;
    transport.current.rate = 1;
    setPlaying(false);
    setRate(1);
    stopAudio();
    releaseVideo();
    setMeter(0);
  }

  function playFrom(from: number) {
    const length = programLength();
    if (length <= 0) {
      setStatus("LOAD A REEL FIRST");
      return;
    }
    const next = from >= length - 0.02 ? 0 : from;
    transport.current.time = next;
    transport.current.playing = true;
    transport.current.rate = 1;
    setTime(next);
    setPlaying(true);
    setRate(1);
    startAudio(next);
  }

  function togglePlay() {
    if (transport.current.playing) pause();
    else playFrom(transport.current.time);
  }

  function seek(next: number, resumeAudio = false) {
    const length = programLength();
    const clamped = Math.min(Math.max(0, next), length);
    publishTime(clamped);
    if (transport.current.playing && transport.current.rate === 1 && resumeAudio) startAudio(clamped);
  }

  function shuttle(direction: -1 | 0 | 1) {
    if (direction === 0) {
      pause();
      setStatus("HOLD");
      return;
    }
    if (programLength() <= 0) {
      setStatus("LOAD A REEL FIRST");
      return;
    }
    const current = transport.current;
    const continuing = current.playing && Math.sign(current.rate) === direction;
    const nextRate = continuing ? Math.min(8, Math.max(-8, current.rate * 2)) : direction;
    current.playing = true;
    current.rate = nextRate;
    setPlaying(true);
    setRate(nextRate);
    if (nextRate === 1) startAudio(current.time);
    else stopAudio();
    setStatus(nextRate < 0 ? `REVERSE ${Math.abs(nextRate)}X` : `FORWARD ${nextRate}X`);
  }

  function splitAtPlayhead() {
    const at = transport.current.time;
    const selected = selectedClip();
    const videoHit = layoutTrack(videoClips).some((clip) => (!selected || clip.id === selected.clip.id) && at > clip.start + 0.12 && at < clip.end - 0.12);
    if (videoHit) {
      const result = splitAtTime(videoClips, at);
      if (result.split) {
        setVideoClips(result.clips);
        setSelectedId(pieceAt(result.clips, at));
        setStatus("SPLIT PICTURE AT THE PLAYHEAD");
        return;
      }
    }
    const audioHit = layoutTrack(audioClips).some((clip) => (!selected || clip.id === selected.clip.id) && at > clip.start + 0.12 && at < clip.end - 0.12);
    if (audioHit) {
      const result = splitAtTime(audioClips, at);
      if (result.split) {
        setAudioClips(result.clips);
        setSelectedId(pieceAt(result.clips, at));
        setStatus("SPLIT AUDIO AT THE PLAYHEAD");
        return;
      }
    }
    setStatus("Move the playhead inside the selected clip to split it.");
  }

  function deleteSelected() {
    const exists =
      videoClips.some((clip) => clip.id === selectedId) || audioClips.some((clip) => clip.id === selectedId);
    if (!selectedId || !exists) {
      setStatus("SELECT A CLIP");
      setSelectedId(null);
      return;
    }
    setVideoClips((clips) => removeClip(clips, selectedId));
    setAudioClips((clips) => removeClip(clips, selectedId));
    setSelectedId(null);
    setStatus("Clip removed");
  }

  function selectedClip(): { clip: Clip; track: "video" | "audio" } | null {
    const video = videoClips.find((clip) => clip.id === selectedId);
    if (video) return { clip: video, track: "video" };
    const audio = audioClips.find((clip) => clip.id === selectedId);
    if (audio) return { clip: audio, track: "audio" };
    return null;
  }

  function assetFor(id: string) {
    return assets.find((asset) => asset.id === id);
  }

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void loadDemo();
    // Start the example once per editor, never on subsequent timeline changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [demo, setDemo] = useState(true);
  function clearProject() {
    pause();
    publishTime(0);
    for (const asset of assets) if (asset.url?.startsWith("blob:")) URL.revokeObjectURL(asset.url);
    videos.current.forEach((v) => v.remove());
    videos.current.clear();
    buffers.current.clear();
    setVideoClips([]);
    setAudioClips([]);
    setAssets([]);
    setSelectedId(null);
    setComparison(null);
    setCaptionText("");
    setProjectName("Untitled Reel");
    setDemo(false);
    setStatus("Ready to import");
  }
  async function loadDemo() {
    if (busy || (assets.length && !window.confirm("Replace this project with the Pacific Drift example?"))) return;
    setBusy("demo");
    setStatus("Loading Pacific Drift");
    try {
      const duration = 12;
      const url = "/reel/pacific-drift-12.mp4";
      let buffer: AudioBuffer;
      if (practice) {
        const { synthesizeBeatBed } = await import("@/engine/demo-audio");
        buffer = (await synthesizeBeatBed(duration, 120)).buffer;
      } else {
        const res = await fetch(url, {priority:"low"});
        if (!res.ok) throw Error("Pacific Drift is unavailable");
        buffer = await getAudio().decodeAudioData(await res.arrayBuffer());
      }
      const peaks = waveformPeaks(buffer.getChannelData(0),640);
      const audioId = createId("asset");
      const pictures: Asset[] = practice ? PRACTICE_SHOTS.map(shot => ({
        id: createId("asset"), name: shot.name + ".webm", kind: "video", duration: 3,
        width: 1280, height: 720, url: shot.url,
      })) : [{id:createId("asset"),name:"Pacific Drift · Muse Video 2.mp4",
        kind:"video",duration,width:1280,height:720,url}];
      setDemo(true);
      setComparison(null);
      const audioAsset: Asset = {
        id: audioId,
        name: practice ? "Practice score" : "Pacific Drift · Wave audio",
        kind: "audio",
        duration: buffer.duration,
        width: 0,
        height: 0,
      };
      const makeClip = (asset: Asset): Clip => ({
        id: createId("clip"),
        assetId: asset.id,
        inPoint: 0,
        outPoint: asset.kind === "audio" ? duration : asset.duration,
        grade: { contrast: 1, saturation: 1, sharpen: 0 },
        volume: asset.kind === "audio" ? 0.9 : 1,
      });
      pause();
      publishTime(0);
      for (const asset of assets) {
        if (asset.url) URL.revokeObjectURL(asset.url);
      }
      videos.current.forEach((video) => video.remove());
      videos.current.clear();
      buffers.current.clear();
      buffers.current.set(audioId, buffer);
      setAssets([...pictures, audioAsset]);
      const clips = practice ? pictures.map(makeClip) : [0,3,6,9].map(inPoint => ({...makeClip(pictures[0]), inPoint, outPoint: inPoint+3}));
      setVideoClips(clips);
      setAudioClips([makeClip(audioAsset)]);
      setBeatsByAsset((current) => ({ ...current, [audioId]: detectBeats(buffer.getChannelData(0), buffer.sampleRate) }));
      setPeaksByAsset((current) => ({ ...current, [audioId]: peaks }));
      setAspectState("16:9");
      setFps(30);
      setStages(
        STAGES.map((stage) => ({
          id: stage.id,
          enabled: ["square-frame", "loudnorm-mix", "beat-sync"].includes(stage.id),
        })),
      );
      setCaptionText("");
      setGuides(false);
      setCoverFrame(true);
      setContactSheet(false);
      setSelectedId(clips[0].id);
      setProjectName("Pacific Drift");
      setStatus((practice ? "Practice reel" : "Muse Video 2") + " · 4 shots · 12 seconds");
    } catch (error) {
      setStatus(error instanceof Error ? error.message.toUpperCase() : "DEMO REEL FAILED");
    } finally {
      setBusy(null);
    }
  }

  const [comparison, setComparison] = useState<{ before: Clip; after: string; id: string } | null>(null);
  async function addFiles(list: FileList | File[], take?: { target: Clip; insert: boolean; compare: boolean }) {
    let added: Clip | undefined;
    setDemo(false);
    const files = [...list];
    for (const file of files) {
      const audio = file.type.startsWith("audio") || /\.(mp3|wav|m4a|aac|ogg|flac)$/i.test(file.name);
      const video = file.type.startsWith("video") || /\.(mp4|webm|mov|m4v)$/i.test(file.name);
      if (!audio && !video) {
        setStatus("USE MP4, WEBM, MOV, MP3, OR WAV");
        continue;
      }
      const url = URL.createObjectURL(file);
      try {
        if (audio) {
          const context = getAudio();
          const buffer = await context.decodeAudioData(await file.arrayBuffer());
          const asset: Asset = {
            id: createId("asset"),
            name: file.name,
            kind: "audio",
            duration: buffer.duration,
            width: 0,
            height: 0,
            url,
          };
          buffers.current.set(asset.id, buffer);
          const beats = detectBeats(buffer.getChannelData(0), buffer.sampleRate);
          const peaks = waveformPeaks(buffer.getChannelData(0), 96);
          setAssets((current) => [...current, asset]);
          setAudioClips((current) => [
            ...current,
            {
              id: createId("clip"),
              assetId: asset.id,
              inPoint: 0,
              outPoint: buffer.duration,
              grade: { contrast: 1, saturation: 1, sharpen: 0 },
              volume: 0.9,
            },
          ]);
          setBeatsByAsset((current) => ({ ...current, [asset.id]: beats }));
          setPeaksByAsset((current) => ({ ...current, [asset.id]: peaks }));
          setStatus(`Audio added · ${file.name}`);
        } else {
          const meta = await probeVideo(url);
          let buffer: AudioBuffer | null = null;
          try {
            buffer = await getAudio().decodeAudioData(await file.arrayBuffer());
          } catch {
            buffer = null;
          }
          const asset: Asset = {
            id: createId("asset"),
            name: file.name,
            kind: "video",
            file,
            duration: meta.duration,
            width: meta.width,
            height: meta.height,
            url,
          };
          if (buffer) {
            buffers.current.set(asset.id, buffer);
            setPeaksByAsset((current) => ({
              ...current,
              [asset.id]: waveformPeaks(buffer.getChannelData(0), 64),
            }));
          }
          setAssets((current) => [...current, asset]);
          const clip: Clip = {
            id: createId("clip"),
            assetId: asset.id,
            inPoint: 0,
            outPoint: meta.duration,
            grade: { contrast: 1, saturation: 1, sharpen: 0 },
            volume: 1,
          };
          const index = take
            ? layoutTrack(dataRef.current.videoClips).findIndex(
                (c) =>
                  c.id === take.target.id &&
                  c.assetId === take.target.assetId &&
                  c.inPoint === take.target.inPoint &&
                  c.outPoint === take.target.outPoint,
              )
            : -1;
          if (take && index >= 0) {
            pause();
            const at = layoutTrack(dataRef.current.videoClips)[index];
            setVideoClips((current) => {
              const updated = [...current];
              updated.splice(index + Number(take.insert), take.insert ? 0 : 1, clip);
              return updated;
            });
            publishTime(take.insert ? at.end : at.start);
            setComparison(take.compare ? { before: take.target, after: asset.id, id: clip.id } : null);
          } else setVideoClips((current) => [...current, clip]);
          added = clip;
          setSelectedId(clip.id);
          setStatus(`Video added · ${file.name}`);
        }
      } catch {
        URL.revokeObjectURL(url);
        setStatus(`COULD NOT DECODE ${file.name.toUpperCase()}`);
      }
    }
    return added;
  }

  function manifest(): JobManifest {
    const clips = [
      ...layoutTrack(videoClips).map((clip) => toManifestClip(clip, "video")),
      ...layoutTrack(audioClips).map((clip) => toManifestClip(clip, "audio")),
    ];
    const caption = captionText.trim();
    return {
      projectName,
      aspect,
      fps,
      clips,
      captions: caption ? [{ text: caption, start: 0.35, end: Math.max(0.7, videoDuration - 0.2) }] : [],
      stages: enabledStages,
      beatMarkers: timelineBeats,
      contactSheet,
      coverFrame,
      creditCapUsd: activeCap,
      modelPicks,
      delivery,
    };
  }

  function toManifestClip(clip: ReturnType<typeof layoutTrack>[number], track: "video" | "audio") {
    const asset = assetFor(clip.assetId);
    return {
      id: clip.id,
      name: asset?.name ?? "Clip",
      track,
      start: clip.start,
      inPoint: clip.inPoint,
      outPoint: clip.outPoint,
      width: asset?.width || undefined,
      height: asset?.height || undefined,
      hasAudio: track === "video" && buffers.current.has(clip.assetId),
      ...(track === "video" ? normalizeEffects(clip) : {}),
      grade: clip.grade,
      volume: clip.volume,
    };
  }

  async function runJob(mode: "dry-run" | "live") {
    if (busy) return;
    if (videoClips.length === 0) {
      setStatus("Add a video before estimating.");
      return;
    }
    setBusy("job");
    setJobError("");
    try {
      const response = await fetch("/api/jobs", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          mode,
          manifest: manifest(),
          batch: batchJob,
          comfyImport: comfyImport.trim() || undefined,
        }),
      });
      const payload = (await response.json()) as JobRecord & { error?: string };
      if (payload.plan) setJob(payload);
      if (!response.ok) {
        setJobError(payload.error || "JOB REJECTED");
        setStatus(payload.error || "JOB REJECTED");
      } else {
        const billing = payload.billing;
        if (mode === "dry-run") setStatus("Render plan ready · No charge");
        else if (billing?.mode === "free") setStatus("FREE CREW PASS · CORNER MARK ON");
        else if (billing) setStatus(`${billing.credits} CREDITS SPENT`);
        else setStatus("Render complete");
        if (mode === "live") void refreshCredits();
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "JOB REQUEST FAILED";
      setJobError(message);
      setStatus(message.toUpperCase());
    } finally {
      setBusy(null);
    }
  }

  async function encodeTimeline(canvas: HTMLCanvasElement, duration: number, mp4: boolean) {
    const { Output, BufferTarget, CanvasSource, AudioBufferSource, Mp4OutputFormat, WebMOutputFormat, canEncodeVideo, canEncodeAudio } = await import("mediabunny");
    const rate = 48000;
    const mix = new OfflineAudioContext(2, Math.ceil(duration * rate), rate);
    let audible = false;
    for (const clip of [...layoutTrack(audioClips), ...layoutTrack(videoClips)]) {
      const buffer = buffers.current.get(clip.assetId);
      if (!buffer || clip.start >= duration) continue;
      const source = mix.createBufferSource();
      source.buffer = buffer;
      const gain = mix.createGain();
      gain.gain.value = clip.volume;
      source.connect(gain).connect(mix.destination);
      source.start(clip.start, clip.inPoint, clip.outPoint - clip.inPoint);
      audible = true;
    }
    const pcm = audible ? await mix.startRendering() : null;
    await settleFrame(canvas, 0, 1);
    const codec = mp4 ? "avc" : "vp9";
    const bitrate = 8_000_000;
    if (!await canEncodeVideo(codec, { width: canvas.width, height: canvas.height, bitrate, frameRate: fps }))
      throw Error("No video encoder");
    const aac = pcm && mp4 && await canEncodeAudio("aac", { sampleRate:rate, numberOfChannels:2, bitrate:128000 });
    const output = new Output({target:new BufferTarget(),format:mp4 ? new Mp4OutputFormat() : new WebMOutputFormat()});
    const track = new CanvasSource(canvas, {codec, bitrate});
    output.addVideoTrack(track,{frameRate:fps});
    const sound = pcm ? new AudioBufferSource({codec:aac ? "aac" : "opus",bitrate:128000}) : null;
    if (sound) output.addAudioTrack(sound);
    await output.start();
    try {
      const count = Math.ceil(duration * fps);
      const draw = async () => {
        for (let i = 0; i < count; i++) {
          const at = i / fps;
          await settleFrame(canvas, at, 1);
          await track.add(at, Math.min(1 / fps, duration - at));
          setExportProgress((i + 1) / count);
        }
        track.close();
      };
      await Promise.all([draw(), pcm && sound ? sound.add(pcm).then(()=>sound.close()) : Promise.resolve()]);
      await output.finalize();
      const ext = mp4 ? "mp4" : "webm";
      downloadBlob(new Blob([output.target.buffer!], {type:"video/"+ext}), slug(projectName)+"."+ext);
      setStatus(ext.toUpperCase() + " saved · " + count + " frames" + (pcm ? aac ? " · AAC" : " · Opus" : ""));
    } catch (error) {
      await output.cancel().catch(()=>{});
      throw error;
    }
  }

  async function exportWebm(mp4 = false) {
    if (busy) return;
    const length = videoDuration;
    if (length < 0.25) {
      setStatus("Add a video before exporting.");
      return;
    }
    if (typeof MediaRecorder === "undefined") {
      setStatus("Video export is unavailable in this browser. Try Chrome.");
      return;
    }
    pause();
    exportingRef.current = true;
    setBusy("export");
    setExportProgress(0);
    const exportCanvas = document.createElement("canvas");
    exportCanvas.className = "export-plate";
    document.body.appendChild(exportCanvas);
    const mime = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"].find((type) =>
      MediaRecorder.isTypeSupported(type),
    );
    try {
      // Frame timestamps must not depend on browser painting speed.
      if (length <= 60 && typeof VideoEncoder !== "undefined") {
        try {
          await encodeTimeline(exportCanvas, length, mp4);
          return;
        } catch {
          setStatus("Using browser recording fallback. Keep this tab visible.");
        }
      }
      await settleFrame(exportCanvas, 0, 1);
      const stream = exportCanvas.captureStream(0);
      const videoTrack = stream.getVideoTracks()[0] as MediaStreamTrack & { requestFrame?: () => void };
      const captureFrame = () => videoTrack.requestFrame?.();
      captureFrame();
      const mix = new AudioContext();
      const destination = mix.createMediaStreamDestination();
      let hasAudio = false;
      const schedule = (buffer: AudioBuffer, clip: ReturnType<typeof layoutTrack>[number]) => {
        const source = mix.createBufferSource();
        source.buffer = buffer;
        const gain = mix.createGain();
        gain.gain.value = clip.volume;
        source.connect(gain);
        gain.connect(destination);
        source.start(mix.currentTime + clip.start, clip.inPoint, clip.outPoint - clip.inPoint);
        hasAudio = true;
      };
      for (const clip of layoutTrack(audioClips)) {
        const buffer = buffers.current.get(clip.assetId);
        if (buffer) schedule(buffer, clip);
      }
      for (const clip of layoutTrack(videoClips)) {
        const buffer = buffers.current.get(clip.assetId);
        if (buffer) schedule(buffer, clip);
      }
      if (hasAudio) {
        const track = destination.stream.getAudioTracks()[0];
        if (track) stream.addTrack(track);
      }
      const nativeMP4 = mp4 && MediaRecorder.isTypeSupported("video/mp4;codecs=avc1.42E01E,mp4a.40.2");
      const recorder = new MediaRecorder(stream, nativeMP4 ? {mimeType:"video/mp4;codecs=avc1.42E01E,mp4a.40.2",videoBitsPerSecond:8_000_000} : mime ? { mimeType: mime, videoBitsPerSecond: 8_000_000 } : undefined);
      const chunks: Blob[] = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data);
      };
      const stopped = new Promise<void>((resolve) => {
        recorder.onstop = () => resolve();
      });
      recorder.start(200);
      const started = performance.now();
      let lastCapture = 0;
      await new Promise<void>((resolve) => {
        const step = () => {
          const elapsed = (performance.now() - started) / 1000;
          const at = Math.min(length, elapsed);
          const frame = captureIndex(elapsed, fps);
          if (frame > lastCapture) {
            renderInto(exportCanvas, Math.min(frame / fps, length - 0.001), 1, true);
            captureFrame();
            lastCapture = frame;
          }
          setExportProgress(at / length);
          publishTime(at);
          if (elapsed >= length) resolve();
          else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });
      releaseVideo();
      recorder.stop();
      await stopped;
      await mix.close();
      const blob = new Blob(chunks, { type: recorder.mimeType || "video/webm" });
      if (!blob.size) throw Error("Empty recording. Try a different browser.");
      if (nativeMP4) {
        downloadBlob(blob, slug(projectName) + ".mp4");
        setStatus("MP4 saved");
        return;
      }
      if (mp4) {
        try {
        const { Input, BlobSource, WEBM, Conversion, Output, Mp4OutputFormat, BufferTarget } =
          await import("mediabunny");
        const input = new Input({ formats: [WEBM], source: new BlobSource(blob) });
        const output = new Output({ format: new Mp4OutputFormat(), target: new BufferTarget() });
        const aac = typeof AudioEncoder !== "undefined" && (await AudioEncoder.isConfigSupported({codec:"mp4a.40.2", sampleRate:48000,numberOfChannels:2,bitrate:128000}).catch(()=>null))?.supported;
        const conversion = await Conversion.init({ input, output, video: { codec: "avc" }, audio: { codec: aac ? "aac" : "opus" } });
        if (!conversion.isValid || conversion.discardedTracks.length) throw Error("WebCodecs unavailable. Use WebM.");
        await conversion.execute();
        downloadBlob(new Blob([output.target.buffer!], { type: "video/mp4" }), slug(projectName) + ".mp4");
        setStatus(aac || !hasAudio ? "MP4 saved" : "MP4 saved with Opus audio");
        return;
        } catch {
          downloadBlob(blob, slug(projectName) + ".webm");
          setStatus("MP4 encoding unavailable. Saved WebM instead.");
          return;
        }
      }
      downloadBlob(blob, slug(projectName) + ".webm");
      setStatus("WebM saved");
    } catch (error) {
      setStatus(error instanceof Error ? error.message.toUpperCase() : "EXPORT FAILED");
    } finally {
      exportCanvas.remove();
      exportingRef.current = false;
      setBusy(null);
      setExportProgress(0);
    }
  }

  async function exportGif(options: { seconds: number; top: string; bottom: string }): Promise<string | null> {
    if (busy) return null;
    const length = programLength();
    if (length < 0.25) {
      setStatus("Add a video before making a GIF.");
      return null;
    }
    const slice = clampGifSlice(transport.current.time, options.seconds, length);
    pause();
    exportingRef.current = true;
    setBusy("export");
    setExportProgress(0);
    const exportCanvas = document.createElement("canvas");
    exportCanvas.className = "export-plate";
    document.body.appendChild(exportCanvas);
    try {
      const data = dataRef.current;
      const size = deliverySize(data.aspect);
      const frame = gifFrameSize(size.w, size.h);
      const scale = frame.w / size.w;
      const count = Math.max(1, Math.round(slice.durationSec * GIF_FPS));
      const frames: Uint8ClampedArray[] = [];
      for (let index = 0; index < count; index += 1) {
        const at = Math.min(length - 0.001, slice.startSec + index / GIF_FPS);
        await settleFrame(exportCanvas, at, scale);
        paintLoopCaptions(exportCanvas, options.top, options.bottom);
        const ctx = exportCanvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) throw new Error("Canvas is unavailable.");
        const image = ctx.getImageData(0, 0, exportCanvas.width, exportCanvas.height);
        frames.push(new Uint8ClampedArray(image.data));
        setExportProgress((index + 1) / (count + 1));
        publishTime(at);
        await new Promise<void>((resolve) => {
          requestAnimationFrame(() => resolve());
        });
      }
      const bytes = encodeLoopingGif(frames, exportCanvas.width, exportCanvas.height, GIF_DELAY_MS);
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      downloadBlob(new Blob([copy], { type: "image/gif" }), `${slug(projectName)}-loop.gif`);
      const laid = layoutTrack(data.videoClips);
      const clip = clipAt(laid, slice.startSec);
      const clipIndex = clip
        ? Math.max(
            0,
            laid.findIndex((item) => item.id === clip.id),
          )
        : 0;
      const script = gifFfmpegScript({
        startSec: slice.startSec,
        durationSec: slice.durationSec,
        width: exportCanvas.width,
        height: exportCanvas.height,
        top: options.top,
        bottom: options.bottom,
        inputPath: `inputs/v${String(clipIndex + 1).padStart(3, "0")}.mp4`,
        outputPath: `output/${slug(projectName)}-loop.gif`,
      });
      setExportProgress(1);
      setStatus("GIF saved");
      return script;
    } catch (error) {
      setStatus(error instanceof Error ? error.message.toUpperCase() : "GIF EXPORT FAILED");
      return null;
    } finally {
      exportCanvas.remove();
      exportingRef.current = false;
      setBusy(null);
      setExportProgress(0);
    }
  }

  async function settleFrame(canvas: HTMLCanvasElement, at: number, scale: number) {
    // Re-evaluate after metadata loads, since a pending seek may have been
    // for another frame. Never encode a stale frame on a decode timeout.
    for (let attempt = 0; attempt < 4; attempt++) {
      const waiting = renderInto(canvas, at, scale);
      if (!waiting.length) return;
      await Promise.all(waiting.map(video => new Promise<void>((resolve, reject) => {
        const finish = () => {
          window.clearTimeout(timer);
          video.removeEventListener("seeked", finish);
          video.removeEventListener("loadeddata", ready);
          video.removeEventListener("error", finish);
          if (video.error || video.readyState < 2 || video.seeking) reject(Error("Could not decode a frame. Check the clip."));
          else resolve();
        };
        const timer = window.setTimeout(finish, 5000);
        video.addEventListener("seeked", finish);
        video.addEventListener("loadeddata", ready);
        function ready() {
          if (!video.seeking) finish();
        }
        video.addEventListener("error", finish);
      })));
    }
    throw Error("Could not seek to the requested frame.");
  }

  function paintLoopCaptions(canvas: HTMLCanvasElement, top: string, bottom: string) {
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    const face = fonts();
    const size = Math.max(16, Math.round(canvas.width / 14));
    ctx.save();
    ctx.font = `700 ${size}px ${face.display}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.miterLimit = 2;
    ctx.lineWidth = Math.max(3, Math.round(size / 7));
    ctx.strokeStyle = "#110E14";
    ctx.fillStyle = "#F5F3EE";
    const draw = (text: string, y: number) => {
      const line = text.trim();
      if (!line) return;
      ctx.strokeText(line, canvas.width / 2, y, canvas.width - 24);
      ctx.fillText(line, canvas.width / 2, y, canvas.width - 24);
    };
    draw(top, canvas.height * 0.12);
    draw(bottom, canvas.height * 0.86);
    ctx.restore();
  }

  function applyTemplate(id: string) {
    const template = templateById(id);
    if (!template) return;
    if (videoClips.length === 0) {
      setStatus("LOAD PICTURE BEFORE A TEMPLATE");
      return;
    }
    const next = applyTemplateClips(
      videoClips,
      template,
      timelineBeats,
      (assetId) => assetFor(assetId)?.duration ?? 30,
    );
    setVideoClips(next);
    setAspectState(template.aspect);
    setFps(template.fps);
    setStages(STAGES.map((stage) => ({ id: stage.id, enabled: template.stages.includes(stage.id) })));
    setCaptionText(template.caption);
    setContactSheet(template.contactSheet);
    setCoverFrame(template.coverFrame);
    setStatus(`${template.name.toUpperCase()} ARMED`);
  }

  function toggleStage(id: StageId) {
    const turningOn = !stages.find((stage) => stage.id === id)?.enabled;
    setStages((current) => current.map((stage) => (stage.id === id ? { ...stage, enabled: !stage.enabled } : stage)));
    if (id === "square-frame" && turningOn) setAspectState("16:9");
    if (id === "rife" && turningOn) setFps(60);
  }

  function setAspect(next: AspectId) {
    setAspectState(next);
    if (next !== "1:1") {
      setStages((current) =>
        current.map((stage) => (stage.id === "square-frame" ? { ...stage, enabled: false } : stage)),
      );
    }
  }

  useEffect(() => {
    let frame = 0;
    let last = performance.now();
    let lastPublish = 0;
    let lastMeter = 0;
    let painted: { canvas: HTMLCanvasElement; data: typeof frameData; at: number } | undefined;
    const loop = (now: number) => {
      const current = transport.current;
      if (current.playing && !exportingRef.current) {
        const delta = (now - last) / 1000;
        let next = current.time + delta * current.rate;
        const length = programLength();
        if (next >= length) {
          next = length;
          current.playing = false;
          current.rate = 1;
          setPlaying(false);
          setRate(1);
          stopAudio();
          releaseVideo();
        } else if (next <= 0) {
          next = 0;
          current.playing = false;
          current.rate = 1;
          setPlaying(false);
          setRate(1);
          stopAudio();
        }
        current.time = next;
        if (now - lastPublish > 40) {
          setTime(next);
          lastPublish = now;
        }
      }
      last = now;
      const preview = canvasRef.current;
      const data = dataRef.current;
      if (preview && !exportingRef.current &&
          (painted?.canvas !== preview || painted.data !== data || painted.at !== current.time) && preview.clientWidth) {
        const waiting = renderInto(preview, current.time, previewScale(data.aspect));
        painted = waiting.length ? undefined : { canvas: preview, data, at: current.time };
      }
      if (current.playing && analyser.current && now - lastMeter > 90) {
        const bins = new Uint8Array(analyser.current.fftSize);
        analyser.current.getByteTimeDomainData(bins);
        let energy = 0;
        for (const value of bins) {
          const sample = (value - 128) / 128;
          energy += sample * sample;
        }
        const level = Math.min(1, Math.sqrt(energy / bins.length) * 5);
        setMeter(level);
        lastMeter = now;
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
    // The loop closes over refs. It is started once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const keys = useRef({ togglePlay, splitAtPlayhead, deleteSelected, shuttle });
  keys.current = { togglePlay, splitAtPlayhead, deleteSelected, shuttle };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat || typingTarget(event.target) || document.querySelector("dialog[open], .welcome, .takes-entry, .songbay")) return;
      const key = event.key.toLowerCase();
      if (event.code === "Space") {
        event.preventDefault();
        keys.current.togglePlay();
      } else if (key === "s") {
        event.preventDefault();
        keys.current.splitAtPlayhead();
      } else if (key === "delete" || key === "backspace") {
        event.preventDefault();
        keys.current.deleteSelected();
      } else if (key === "j") keys.current.shuttle(-1);
      else if (key === "k") keys.current.shuttle(0);
      else if (key === "l") keys.current.shuttle(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [modelsResponse, statusResponse] = await Promise.all([fetch("/api/models"), fetch("/api/status")]);
        if (!modelsResponse.ok || !statusResponse.ok) throw new Error("registry");
        const models = (await modelsResponse.json()) as { stages?: unknown[] };
        const statusPayload = (await statusResponse.json()) as { daytonaConfigured?: boolean; creditCapUsd?: number };
        if (cancelled) return;
        if (!Array.isArray(models.stages) || models.stages.length !== STAGES.length) throw new Error("registry shape");
        setRegistry("live");
        setDaytonaConfigured(Boolean(statusPayload.daytonaConfigured));
        if (typeof statusPayload.creditCapUsd === "number") setCreditCapUsd(statusPayload.creditCapUsd);
      } catch {
        if (!cancelled) setRegistry("offline");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const update = () => void refreshCredits();
    window.addEventListener("studio-auth", update);
    return () => window.removeEventListener("studio-auth", update);
  }, []);
  async function refreshCredits() {
    try {
      const response = await fetch("/api/credits");
      if (!response.ok) {
        setCreditView(null);
        return;
      }
      setCreditView((await response.json()) as CreditView);
    } catch {
      setCreditView(null);
    }
  }

  useEffect(() => {
    void refreshCredits();
    const params = new URLSearchParams(window.location.search);
    if (params.get("checkout") === "success" || params.get("checkout") === "cancel") {
      setCreditsOpen(true);
      setStatus(
        params.get("checkout") === "success" ? "Checkout complete · Your balance will update shortly" : "CHECKOUT CANCELLED",
      );
    }
  }, []);

  useEffect(() => {
    const owned = videos.current;
    const stored = buffers.current;
    return () => {
      owned.forEach((video) => {
        const src = video.currentSrc || video.src;
        video.remove();
        if (src.startsWith("blob:")) URL.revokeObjectURL(src);
      });
      owned.clear();
      stored.clear();
    };
  }, []);

  const mixKey = useMemo(() => JSON.stringify([audioClips, videoClips].map(track =>
    track.map(({ assetId, inPoint, outPoint, volume }) => [assetId, inPoint, outPoint, volume])
  )), [audioClips, videoClips]);
  useEffect(()=>{
    if(transport.current.playing && !exportingRef.current) startAudio(transport.current.time);
    // Reschedule only for timing, order, source or volume changes, never for color edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[mixKey]);
  const laidVideo = layoutTrack(videoClips);
  const laidAudio = layoutTrack(audioClips);
  const selection = selectedClip();

  return {
    projectName,
    setProjectName,
    aspect,
    setAspect,
    fps,
    setFps,
    assets,
    videoClips: laidVideo,
    audioClips: laidAudio,
    selectedId,
    setSelectedId,
    stages,
    setStages,
    captionText,
    setCaptionText,
    guides,
    setGuides,
    contactSheet,
    setContactSheet,
    coverFrame,
    setCoverFrame,
    status,
    playing,
    rate,
    time,
    timelineBeats,
    peaksByAsset,
    busy,
    exportProgress,
    job,
    jobError,
    registry,
    daytonaConfigured,
    creditCapUsd,
    activeCap,
    setCapOverride,
    meter,
    estimate,
    quote,
    delivery,
    setDelivery,
    batchJob,
    setBatchJob,
    comfyImport,
    setComfyImport,
    creditsOpen,
    setCreditsOpen,
    creditView,
    testCheckout,
    async buyPack(packId: string) {
      setBusy("job");
      try {
        const response = await fetch("/api/checkout", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ packId }),
        });
        const payload = (await response.json()) as {
          error?: string;
          mode?: string;
          url?: string;
          sessionId?: string;
          pack?: CreditPack;
        };
        if (!response.ok || payload.error) {
          setStatus(payload.error || "CHECKOUT FAILED");
          return;
        }
        if (payload.mode === "live" && payload.url) {
          window.location.href = payload.url;
          return;
        }
        if (payload.sessionId && payload.pack) {
          setTestCheckout({
            sessionId: payload.sessionId,
            packName: payload.pack.name,
            priceUsd: payload.pack.priceUsd,
            credits: payload.pack.credits,
          });
          setCreditsOpen(true);
        }
      } catch (error) {
        setStatus(error instanceof Error ? error.message : "CHECKOUT FAILED");
      } finally {
        setBusy(null);
      }
    },
    async confirmTestPack() {
      if (!testCheckout) return;
      setBusy("job");
      try {
        const response = await fetch("/api/checkout", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ confirm: true, sessionId: testCheckout.sessionId }),
        });
        const payload = (await response.json()) as { error?: string; account?: CreditView };
        if (!response.ok || payload.error) {
          setStatus(payload.error || "TEST CHECKOUT FAILED");
          return;
        }
        if (payload.account)
          setCreditView((current) => ({
            ...(current ?? payload.account!),
            ...payload.account!,
            stripe: current?.stripe ?? false,
            packs: current?.packs ?? [],
          }));
        setTestCheckout(null);
        setStatus("TEST PACK LANDED · $0 CHARGED");
        await refreshCredits();
      } catch (error) {
        setStatus(error instanceof Error ? error.message : "TEST CHECKOUT FAILED");
      } finally {
        setBusy(null);
      }
    },
    modelPicks,
    setModelPick(role: Exclude<keyof ModelPicks, "icLoras">, id: string) {
      setModelPicks((current) => ({ ...current, [role]: id }));
    },
    toggleIcLora(id: string) {
      setModelPicks((current) => ({
        ...current,
        icLoras: current.icLoras.includes(id)
          ? current.icLoras.filter((item) => item !== id)
          : [...current.icLoras, id],
      }));
    },
    canvasRef,
    sinkRef,
    fileRef,
    programDuration,
    selection,
    assetFor,
    demo,
    practice,
    clearProject,
    loadDemo,
    addFiles,
    async appendTake(file: File, beats: {start: number; end: number}[]) {
      if (busy || !beats.length) return false;
      pause();
      const replaceDemo = demo && !assets.some(a => a.file);
      const clip = await addFiles([file]);
      if (!clip) return false;
      const cuts = beats.map(b => ({
        ...clip, id: createId("clip"), inPoint: b.start, outPoint: Math.min(b.end, clip.outPoint),
      }));
      // addFiles probes the media and initially appends one untrimmed clip.
      setVideoClips(current => [...(replaceDemo ? [] : current.filter(c => c.id !== clip.id)), ...cuts]);
      if (replaceDemo) {
        setAudioClips([]);
        setCaptionText("");
        setCoverFrame(false);
        setProjectName(file.name.replace(/\.[^.]+$/, "").slice(0, 48));
      }
      setComparison(null);
      setSelectedId(cuts[0].id);
      publishTime(replaceDemo ? 0 : videoDuration);
      setStatus("TAKE ADDED · " + cuts.length + (cuts.length === 1 ? " BEAT" : " BEATS"));
      return true;
    },
    async loadBenchmark(name: "720p" | "1080p" | "combined") {
      const root = process.env.NEXT_PUBLIC_BENCHMARK_ORIGIN;
      if (!root || busy) return;
      setBusy("demo");
      try {
        const download = async (file: string) => {
          const r = await fetch(root + "/" + file + ".mp4");
          if (!r.ok) throw Error("Missing clip");
          return new File([await r.blob()], file.split("/").pop() + ".mp4", { type: "video/mp4" });
        };
        const pair = name === "combined";
        const first = await addFiles([await download(pair ? "source" : name)]);
        if (first && !pair) {
          pause();
          setComparison(null);
          publishTime(videoDuration);
        }
        if (first && pair) {
          const after = await download("originals/hearthcut_bench_60fps");
          await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          await addFiles([after], { target: first, insert: false, compare: true });
        }
      } catch {
        setStatus("BENCHMARK MEDIA UNAVAILABLE");
      } finally {
        setBusy(null);
      }
    },
    comparison,
    refreshCredits,
    slow() {
      if (rate === 0.5) {
        pause();
        return;
      }
      playFrom(transport.current.time);
      stopAudio();
      transport.current.rate = 0.5;
      setRate(0.5);
    },
    acceptTake() {
      setComparison(null);
    },
    restore() {
      if (!comparison) return;
      setVideoClips((current) => current.map((c) => (c.id === comparison.id ? comparison.before : c)));
      setSelectedId(comparison.before.id);
      setComparison(null);
    },
    muted,
    toggleMute() {
      if (master.current) master.current.gain.value = muted ? 1 : 0;
      setMuted(!muted);
    },
    pause,
    addScore(score:ReturnType<typeof compose>,name:string,replaceId?:string){
      pause();
      const buffer=getAudio().createBuffer(2,score.left.length,musicRate);
      buffer.getChannelData(0).set(score.left);
      buffer.getChannelData(1).set(score.right);
      const id=createId("asset"),clip:Clip={id:createId("clip"),assetId:id,inPoint:0,outPoint:buffer.duration,volume:.65,grade:{contrast:1,saturation:1,sharpen:0}};
      const start=laidAudio.find(c=>c.id===replaceId)?.start??trackDuration(audioClips);
      buffers.current.set(id,buffer);
      setAssets(current=>[...current,{id,name,kind:"audio",duration:buffer.duration,width:0,height:0}]);
      setAudioClips(current=>replaceId?current.map(c=>c.id===replaceId?clip:c):[...current,clip]);
      setPeaksByAsset(current=>({...current,[id]:waveformPeaks(score.left,640)}));
      setBeatsByAsset(current=>({...current,[id]:score.beats}));
      publishTime(start);
      setSelectedId(clip.id);
      setStatus("Music ready · Press play to hear the mix");
    },
    togglePlay,
    seek,
    shuttle,
    splitAtPlayhead,
    deleteSelected,
    toggleStage,
    applyTemplate,
    runJob,
    exportWebm,
    exportGif,
    reorderStages(from: number, to: number) {
      setStages((current) => {
        if (from === to || from < 0 || to < 0 || from >= current.length || to >= current.length) return current;
        const next = current.slice();
        const [item] = next.splice(from, 1);
        next.splice(to, 0, item);
        return next;
      });
    },
    nudge(direction: -1 | 1) {
      if (!selection) return;
      if (selection.track === "video") setVideoClips((clips) => moveClip(clips, selection.clip.id, direction));
      else setAudioClips((clips) => moveClip(clips, selection.clip.id, direction));
    },
    reorder(track: "video" | "audio", from: number, to: number) {
      if (track === "video") setVideoClips((clips) => reorderClip(clips, from, to));
      else setAudioClips((clips) => reorderClip(clips, from, to));
    },
    trim(id: string, edge: "in" | "out", value: number) {
      const video = videoClips.find((clip) => clip.id === id);
      const audio = audioClips.find((clip) => clip.id === id);
      const asset = assetFor((video ?? audio)?.assetId ?? "");
      const limit = asset?.duration ?? value;
      if (video) setVideoClips((clips) => trimClip(clips, id, edge, value, limit));
      if (audio) setAudioClips((clips) => trimClip(clips, id, edge, value, limit));
    },
    setEffects(partial: Partial<ClipEffects>) {
      if (selection?.track !== "video") return;
      setVideoClips(clips => clips.map(clip => clip.id === selection.clip.id
        ? { ...clip, ...normalizeEffects({ ...clip, ...partial }) } : clip));
    },
    setGrade(partial: Partial<Clip["grade"]>) {
      if (!selection || selection.track !== "video") return;
      setVideoClips((clips) =>
        clips.map((clip) => (clip.id === selection.clip.id ? { ...clip, grade: { ...clip.grade, ...partial } } : clip)),
      );
    },
    setVolume(volume: number) {
      if (!selection) return;
      const apply = (clips: Clip[]) =>
        clips.map((clip) => (clip.id === selection.clip.id ? { ...clip, volume } : clip));
      if (selection.track === "video") setVideoClips(apply);
      else setAudioClips(apply);
    },
    removeAsset(id: string) {
      if (comparison && [comparison.before.assetId, comparison.after].includes(id)) setComparison(null);
      const asset = assetFor(id);
      if (asset?.url) URL.revokeObjectURL(asset.url);
      buffers.current.delete(id);
      for (const key of [id + ":0", id + ":1"]) {
        const video = videos.current.get(key);
        video?.pause();
        video?.remove();
        videos.current.delete(key);
      }
      setAssets((current) => current.filter((item) => item.id !== id));
      setVideoClips((clips) => clips.filter((clip) => clip.assetId !== id));
      setAudioClips((clips) => clips.filter((clip) => clip.assetId !== id));
    },
  };
}

export type EditorController = ReturnType<typeof useEditor>;

function probeVideo(url: string): Promise<{ duration: number; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.onloadedmetadata = () => {
      const duration = video.duration;
      if (!Number.isFinite(duration) || duration <= 0) {
        reject(new Error("duration"));
        return;
      }
      resolve({ duration, width: video.videoWidth || 1920, height: video.videoHeight || 1080 });
    };
    video.onerror = () => reject(new Error("unreadable"));
    video.src = url;
  });
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function slug(name: string) {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "hearthcut"
  );
}
