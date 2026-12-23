import { resolveCreditCap } from "./cap";
import { estimateJob } from "./estimate";
import { evenDimension, slugify } from "./format";
import { DEFAULT_GPU_IMAGE, gpuById, modelById, resolveModelPicks, stageById } from "./models";
import type {
  AspectId,
  ComfyNode,
  ComfyWorkflow,
  Grade,
  JobManifest,
  JobPlan,
  ManifestClip,
  ModelPicks,
  SandboxSpec,
  StageId,
} from "./types";

const FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf";

interface InputSource {
  fileName: string;
  lavfi: string;
  label: string;
  durationSec: number;
  kind: "video" | "audio";
}

interface Segment {
  inputIndex: number;
  inPoint: number;
  outPoint: number;
  grade: Grade;
}

export function buildPlan(
  manifest: JobManifest,
  creditCapUsd = resolveCreditCap(manifest.creditCapUsd),
  options?: { watermark?: boolean },
): JobPlan {
  const cap = resolveCreditCap(creditCapUsd);
  const stages = manifest.stages;
  const square = stages.includes("square-frame");
  const aspect: AspectId = square ? "1:1" : manifest.aspect;
  const blurFill = square;
  const size = scaledSize(deliverySize(aspect), manifest.delivery);
  const outputFps = stages.includes("rife") ? 60 : manifest.fps;
  const { videos, audios } = relayout(manifest.clips);
  const videoDurationSec = videos.reduce((total, clip) => total + durationOf(clip), 0);
  const picks = resolveModelPicks(manifest.modelPicks);
  const estimate = estimateJob(videoDurationSec, stages, cap, picks);
  const gpu = gpuById(estimate.gpuId);
  const inputs = buildInputs(videos, audios, manifest.fps);
  const watermark = options?.watermark === true;
  const fileGraph = graphFor("files", videos, audios, manifest, size, blurFill, outputFps, videoDurationSec, watermark);
  const sandboxGraph = graphFor(
    "lavfi",
    videos,
    audios,
    manifest,
    size,
    blurFill,
    outputFps,
    videoDurationSec,
    watermark,
  );
  const slug = slugify(manifest.projectName);
  const fileCommands = commandsFor("files", inputs, fileGraph, slug, outputFps, manifest);
  const sandboxCommands = commandsFor("lavfi", inputs, sandboxGraph, slug, outputFps, manifest);
  const comfyEnabled = stages.some((stageId) => stageById(stageId).kind === "comfy");
  const workflow = buildWorkflow(videos, stages, outputFps, slug, picks);
  const envVars: Record<string, string> = {};
  if (process.env.COMFY_URL) envVars.COMFY_URL = process.env.COMFY_URL;
  const sandbox: SandboxSpec = {
    image: process.env.HEARTHCUT_GPU_IMAGE || DEFAULT_GPU_IMAGE,
    spot: true,
    autoStopInterval: 15,
    autoDeleteInterval: 0,
    ephemeral: true,
    ttlMinutes: 15,
    public: false,
    language: "python",
    resources: {
      cpu: gpu.cpu,
      memoryGiB: gpu.memoryGiB,
      diskGiB: gpu.diskGiB,
      gpu: 1,
      gpuType: gpu.daytonaGpuType,
    },
    labels: { app: "hearthcut" },
    envVars,
  };
  return {
    projectName: manifest.projectName,
    slug,
    aspect,
    fps: manifest.fps,
    outputFps,
    width: size.w,
    height: size.h,
    blurFill,
    videoDurationSec,
    stages,
    estimate,
    creditCapUsd: cap,
    ffmpegScript: toScript(fileCommands, inputs, manifest.projectName),
    ffmpegArgv: fileCommands,
    sandboxCommands,
    comfy: { enabled: comfyEnabled, workflow },
    sandbox,
    guardrails: {
      spotOnly: true,
      createFromSnapshot: false,
      autoStopMinutes: 15,
      ttlMinutes: 15,
      creditCapUsd: cap,
      cleanup: "finally",
    },
    inputs: inputs.map((input) => ({
      fileName: input.fileName,
      label: input.label,
      durationSec: round3(input.durationSec),
      kind: input.kind,
    })),
  };
}

export function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

export function escapeDrawtext(text: string): string {
  return text
    .replace(/[\r\n]+/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/'/g, "")
    .replace(/:/g, "\\:")
    .replace(/%/g, "\\%")
    .replace(/[[\]]/g, "")
    .slice(0, 120);
}

function graphFor(
  mode: "files" | "lavfi",
  videos: ManifestClip[],
  audios: ManifestClip[],
  manifest: JobManifest,
  size: { w: number; h: number },
  blurFill: boolean,
  outputFps: number,
  videoDurationSec: number,
  watermark = false,
): string {
  const lines: string[] = [];
  const segments = segmentsFor(videos, manifest.beatMarkers, manifest.stages.includes("beat-sync"), mode);
  const counts = new Map<number, number>();
  for (const segment of segments) counts.set(segment.inputIndex, (counts.get(segment.inputIndex) ?? 0) + 1);
  const splitDone = new Set<number>();
  const branch = new Map<number, number>();
  segments.forEach((segment, index) => {
    const count = counts.get(segment.inputIndex) ?? 1;
    if (count > 1 && !splitDone.has(segment.inputIndex)) {
      const pads = Array.from({ length: count }, (_, pad) => `[b${segment.inputIndex}_${pad}]`).join("");
      lines.push(`[${segment.inputIndex}:v]fps=${manifest.fps},split=${count}${pads}`);
      splitDone.add(segment.inputIndex);
    }
    const cursor = branch.get(segment.inputIndex) ?? 0;
    const head = count > 1 ? `[b${segment.inputIndex}_${cursor}]` : `[${segment.inputIndex}:v]`;
    if (count > 1) branch.set(segment.inputIndex, cursor + 1);
    const fpsBit = count > 1 ? "" : `fps=${manifest.fps},`;
    const grade = segment.grade;
    lines.push(
      `${head}${fpsBit}trim=start=${num(segment.inPoint)}:end=${num(segment.outPoint)},setpts=PTS-STARTPTS,eq=contrast=${num(grade.contrast)}:saturation=${num(grade.saturation)},unsharp=5:5:${num(grade.sharpen * 1.1)}:5:5:0[g${index}]`,
    );
    if (blurFill) {
      lines.push(`[g${index}]split=2[fg${index}][bg${index}]`);
      lines.push(
        `[bg${index}]scale=${size.w}:${size.h}:force_original_aspect_ratio=increase,crop=${size.w}:${size.h},boxblur=24:2,eq=brightness=-0.16:saturation=1.15[bgb${index}]`,
      );
      lines.push(`[fg${index}]scale=${size.w}:${size.h}:force_original_aspect_ratio=decrease[fgb${index}]`);
      lines.push(`[bgb${index}][fgb${index}]overlay=(W-w)/2:(H-h)/2,vignette=angle=PI/5,setsar=1[v${index}]`);
    } else {
      lines.push(
        `[g${index}]scale=${size.w}:${size.h}:force_original_aspect_ratio=decrease,pad=${size.w}:${size.h}:(ow-iw)/2:(oh-ih)/2:color=0x110E14,setsar=1[v${index}]`,
      );
    }
  });
  lines.push(`${segments.map((_, index) => `[v${index}]`).join("")}concat=n=${segments.length}:v=1:a=0[vcat]`);
  let last = "vcat";
  manifest.captions.forEach((caption, index) => {
    const next = `cap${index}`;
    const fontsize = Math.max(28, Math.round(size.h * 0.042));
    lines.push(
      `[${last}]drawtext=fontfile=${FONT}:text='${escapeDrawtext(caption.text)}':fontsize=${fontsize}:fontcolor=0xF5F3EE:borderw=3:bordercolor=0x110E14:x=(w-text_w)/2:y=h*0.78:enable='between(t,${num(caption.start)},${num(caption.end)})'[${next}]`,
    );
    last = next;
  });
  if (manifest.stages.includes("rife")) {
    lines.push(`[${last}]minterpolate=fps=${outputFps}:mi_mode=blend[vr]`);
    last = "vr";
  }
  if (manifest.stages.includes("upscale")) {
    lines.push(`[${last}]scale=iw*2:ih*2:flags=lanczos[vu]`);
    last = "vu";
  }
  if (watermark) {
    const mark = Math.max(16, Math.round(size.h * 0.02));
    lines.push(
      `[${last}]drawtext=fontfile=${FONT}:text='studio.dollargif.com':fontsize=${mark}:fontcolor=0xF5F3EE@0.78:x=w-text_w-28:y=22[mark]`,
    );
    last = "mark";
  }
  lines.push(`[${last}]format=yuv420p[vout]`);
  const audio = audioFilters(mode, videos, audios, manifest.stages.includes("loudnorm-mix"), videoDurationSec);
  lines.push(...audio.lines);
  return lines.join(";");
}

function audioFilters(
  mode: "files" | "lavfi",
  videos: ManifestClip[],
  audios: ManifestClip[],
  loudnorm: boolean,
  videoDurationSec: number,
): { lines: string[]; hasAudio: boolean } {
  const labels: string[] = [];
  const lines: string[] = [];
  const push = (stream: string, inPoint: number, outPoint: number, delayMs: number, volume: number) => {
    const label = `a${labels.length}`;
    lines.push(
      `${stream}aformat=sample_fmts=fltp:channel_layouts=stereo,atrim=start=${num(inPoint)}:end=${num(outPoint)},asetpts=PTS-STARTPTS,adelay=${delayMs}|${delayMs},volume=${num(volume)}[${label}]`,
    );
    labels.push(label);
  };
  if (mode === "files") {
    videos.forEach((clip, index) => {
      if (!clip.hasAudio) return;
      push(`[${index}:a]`, clip.inPoint, clip.outPoint, Math.round(clip.start * 1000), clip.volume ?? 1);
    });
  }
  audios.forEach((clip, ordinal) => {
    const index = videos.length + ordinal;
    const span = durationOf(clip);
    const inPoint = mode === "lavfi" ? 0 : clip.inPoint;
    const outPoint = mode === "lavfi" ? span : clip.outPoint;
    push(`[${index}:a]`, inPoint, outPoint, Math.round(clip.start * 1000), clip.volume ?? 1);
  });
  if (labels.length === 0) return { lines, hasAudio: false };
  let mixed = labels[0];
  if (labels.length > 1) {
    lines.push(
      `[${labels.join("][")}]amix=inputs=${labels.length}:duration=longest:dropout_transition=0:normalize=0[amix]`,
    );
    mixed = "amix";
  }
  const norm = loudnorm ? "loudnorm=I=-14:TP=-1.5:LRA=11," : "";
  lines.push(`[${mixed}]${norm}apad,atrim=start=0:end=${num(videoDurationSec)},asetpts=PTS-STARTPTS[aout]`);
  return { lines, hasAudio: true };
}

function commandsFor(
  mode: "files" | "lavfi",
  inputs: InputSource[],
  graph: string,
  slug: string,
  outputFps: number,
  manifest: JobManifest,
): string[][] {
  const hasAudio = graph.includes("[aout]");
  const args = ["ffmpeg", "-y", "-hide_banner"];
  for (const input of inputs) {
    if (mode === "lavfi") args.push("-f", "lavfi", "-i", input.lavfi);
    else args.push("-i", input.fileName);
  }
  args.push("-filter_complex", graph, "-map", "[vout]");
  if (hasAudio) args.push("-map", "[aout]");
  args.push("-r", String(outputFps), "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p");
  if (hasAudio) args.push("-c:a", "aac", "-b:a", "192k");
  args.push("-movflags", "+faststart", `output/${slug}.mp4`);
  const commands = [args];
  if (manifest.contactSheet) {
    commands.push([
      "ffmpeg",
      "-y",
      "-hide_banner",
      "-i",
      `output/${slug}.mp4`,
      "-vf",
      "fps=1,scale=320:320:force_original_aspect_ratio=increase,crop=320:320,tile=4x4",
      "-frames:v",
      "1",
      "output/contact.jpg",
    ]);
  }
  if (manifest.coverFrame) {
    commands.push(["ffmpeg", "-y", "-hide_banner", "-i", `output/${slug}.mp4`, "-frames:v", "1", "output/cover.jpg"]);
  }
  return commands;
}

function toScript(commands: string[][], inputs: InputSource[], projectName: string): string {
  const header = [
    "#!/usr/bin/env bash",
    `# HearthCut assembly for ${projectName}`,
    "# Copy timeline media onto the input paths, install ffmpeg and fonts-dejavu-core, then run.",
    "set -euo pipefail",
    'cd "$(dirname "$0")"',
    "mkdir -p inputs output",
    ...inputs.map(
      (input) => `#   ${input.fileName}  <- ${input.label} (${input.durationSec.toFixed(2)}s ${input.kind})`,
    ),
    "",
  ];
  const body = commands.map((argv) => argv.map(shellQuote).join(" \\\n  ")).join("\n\n");
  return `${header.join("\n")}\n${body}\n`;
}

function buildInputs(videos: ManifestClip[], audios: ManifestClip[], fps: number): InputSource[] {
  const inputs: InputSource[] = [];
  videos.forEach((clip, index) => {
    const span = durationOf(clip);
    const width = evenDimension(clip.width ?? 1080, 1080);
    const height = evenDimension(clip.height ?? 1920, 1920);
    inputs.push({
      fileName: `inputs/v${String(index + 1).padStart(3, "0")}.mp4`,
      lavfi: `color=c=0x1B1621:s=${width}x${height}:r=${fps}:d=${num(span + 0.1)}`,
      label: clip.name,
      durationSec: span,
      kind: "video",
    });
  });
  audios.forEach((clip, index) => {
    const span = durationOf(clip);
    inputs.push({
      fileName: `inputs/a${String(index + 1).padStart(3, "0")}.wav`,
      lavfi: `sine=frequency=90:sample_rate=48000:duration=${num(span + 0.1)}`,
      label: clip.name,
      durationSec: span,
      kind: "audio",
    });
  });
  return inputs;
}

function segmentsFor(videos: ManifestClip[], beats: number[], beatSync: boolean, mode: "files" | "lavfi"): Segment[] {
  const segments: Segment[] = [];
  for (const [index, clip] of videos.entries()) {
    const span = durationOf(clip);
    const end = clip.start + span;
    const points = [clip.start];
    if (beatSync) {
      for (const beat of [...beats].sort((a, b) => a - b)) {
        if (beat > clip.start + 0.12 && beat < end - 0.12) points.push(beat);
      }
    }
    points.push(end);
    for (let cursor = 0; cursor < points.length - 1; cursor += 1) {
      const sourceIn = clip.inPoint + (points[cursor] - clip.start);
      const sourceOut = clip.inPoint + (points[cursor + 1] - clip.start);
      segments.push({
        inputIndex: index,
        inPoint: mode === "lavfi" ? sourceIn - clip.inPoint : sourceIn,
        outPoint: mode === "lavfi" ? sourceOut - clip.inPoint : sourceOut,
        grade: clip.grade ?? { contrast: 1, saturation: 1, sharpen: 0 },
      });
    }
  }
  return segments;
}

function buildWorkflow(
  videos: ManifestClip[],
  stages: StageId[],
  outputFps: number,
  slug: string,
  picks: ModelPicks,
): ComfyWorkflow {
  const prompt: Record<string, ComfyNode> = {};
  const first = videos[0];
  prompt["1"] = {
    class_type: "VHS_LoadVideo",
    inputs: {
      video: "inputs/v001.mp4",
      force_rate: 0,
      force_size: "Disabled",
      frame_load_cap: 0,
      skip_first_frames: 0,
      select_every_nth: 1,
    },
    _meta: { title: first ? `Load ${first.name}` : "Load timeline picture", pack: "ComfyUI-VideoHelperSuite" },
  };
  let imageNode = "1";
  let nextId = 2;
  const models: ComfyWorkflow["extra_data"]["hearthcut"]["models"] = [];
  const addModel = (stageId: string, modelId: string) => {
    const model = modelById(modelId);
    if (!model) return;
    models.push({ stageId, hfId: model.hfId, name: model.name, license: model.license, gated: model.gated });
  };
  const pushNode = (node: ComfyNode) => {
    const id = String(nextId);
    prompt[id] = node;
    nextId += 1;
    return id;
  };
  if (stages.includes("ltx-2.5")) {
    const generator = modelById(picks.generator);
    if (generator) {
      addModel("ltx-2.5", generator.id);
      if (generator.id === "ltx-2.5") {
        pushNode({
          class_type: "LTXVLoader",
          inputs: { ckpt_name: "ltx-2.5-22b-distilled.safetensors", repo_id: generator.hfId, gated: true },
          _meta: { title: generator.name, hfId: generator.hfId, pack: "ComfyUI-LTXVideo", license: generator.license },
        });
        for (const loraId of picks.icLoras) {
          const lora = modelById(loraId);
          if (!lora) continue;
          addModel("ltx-2.5", lora.id);
          pushNode({
            class_type: "LTXVLoRALoader",
            inputs: { lora_name: `${lora.id}.safetensors`, repo_id: lora.hfId, gated: true },
            _meta: { title: lora.name, hfId: lora.hfId, pack: "ComfyUI-LTXVideo", license: lora.license },
          });
        }
      } else {
        pushNode({
          class_type: "WanVideoModelLoader",
          inputs: { model: generator.hfId, repo_id: generator.hfId },
          _meta: {
            title: generator.name,
            hfId: generator.hfId,
            pack: "ComfyUI-WanVideoWrapper",
            license: generator.license,
          },
        });
      }
    }
  }
  if (stages.includes("comfy-v2v")) {
    const vfx = modelById(picks.vfx);
    const matte = modelById(picks.matte);
    if (vfx) {
      addModel("comfy-v2v", vfx.id);
      const bernini = vfx.id === "bernini-r";
      pushNode({
        class_type: bernini ? "BerniniRLoader" : "WanVideoModelLoader",
        inputs: { model: vfx.hfId, repo_id: vfx.hfId },
        _meta: {
          title: vfx.name,
          hfId: vfx.hfId,
          pack: bernini ? "Comfy-Org/Bernini-R" : "ComfyUI-WanVideoWrapper",
          license: vfx.license,
        },
      });
    }
    if (matte) {
      addModel("comfy-v2v", matte.id);
      if (matte.id === "birefnet") {
        pushNode({
          class_type: "BiRefNetLoader",
          inputs: { model: "BiRefNet", repo_id: matte.hfId },
          _meta: { title: matte.name, hfId: matte.hfId, pack: "Comfy-Org/BiRefNet", license: matte.license },
        });
      } else {
        pushNode({
          class_type: "DownloadAndLoadSAM2Model",
          inputs: { model: "sam2.1_hiera_large.safetensors", repo_id: matte.hfId, segmentor: "video", device: "cuda" },
          _meta: { title: matte.name, hfId: matte.hfId, pack: "ComfyUI-segment-anything-2", license: matte.license },
        });
      }
    }
  }
  if (stages.includes("rife")) {
    const interp = modelById(picks.interp);
    if (interp) {
      addModel("rife", interp.id);
      const film = interp.id === "film";
      imageNode = pushNode({
        class_type: film ? "FILM VFI" : "RIFE VFI",
        inputs: {
          ckpt_name: film ? "film_net_fp16.pt" : "rife426.pth",
          repo_id: interp.hfId,
          multiplier: 2,
          frames: [imageNode, 0],
        },
        _meta: { title: interp.name, hfId: interp.hfId, pack: "ComfyUI-Frame-Interpolation", license: interp.license },
      });
    }
  }
  if (stages.includes("upscale")) {
    const up = modelById(picks.upscale);
    if (up) {
      addModel("upscale", up.id);
      if (up.id === "ltx-ic-2x") {
        imageNode = pushNode({
          class_type: "LTXVLoRALoader",
          inputs: {
            lora_name: "pixel-spatial-upscaler.safetensors",
            repo_id: up.hfId,
            gated: true,
            image: [imageNode, 0],
          },
          _meta: { title: up.name, hfId: up.hfId, pack: "ComfyUI-LTXVideo", license: up.license },
        });
      } else if (up.id === "flashvsr") {
        imageNode = pushNode({
          class_type: "FlashVSRUpscale",
          inputs: { repo_id: up.hfId, image: [imageNode, 0] },
          _meta: { title: up.name, hfId: up.hfId, pack: "FlashVSR", license: up.license },
        });
      } else {
        const loaderId = pushNode({
          class_type: "SeedVR2Load",
          inputs: { model: up.id === "seedvr2-3b" ? "seedvr2-3b" : "seedvr2-7b", repo_id: up.hfId },
          _meta: { title: up.name, hfId: up.hfId, pack: "Comfy-Org/SeedVR2", license: up.license },
        });
        imageNode = pushNode({
          class_type: "SeedVR2Upscale",
          inputs: { model: [loaderId, 0], image: [imageNode, 0] },
          _meta: { title: `${up.name} upscale`, hfId: up.hfId, pack: "Comfy-Org/SeedVR2", license: up.license },
        });
      }
    }
  }
  if (stages.includes("loudnorm-mix")) addModel("loudnorm-mix", picks.foley);
  pushNode({
    class_type: "VHS_VideoCombine",
    inputs: {
      images: [imageNode, 0],
      frame_rate: outputFps,
      loop_count: 0,
      filename_prefix: slug,
      format: "video/h264-mp4",
      pingpong: false,
      save_output: true,
    },
    _meta: { title: "Write master", pack: "ComfyUI-VideoHelperSuite" },
  });
  const gatedIds = [...new Set(models.filter((model) => model.gated).map((model) => model.hfId))];
  return {
    client_id: "hearthcut",
    prompt,
    extra_data: {
      hearthcut: {
        models,
        gatedNote:
          gatedIds.length > 0
            ? "Accept the LTX-2.x Community License on each gated Hugging Face card before a sandbox can download these weights. HearthCut is a general Daytona GPU video editor, not an LTX product."
            : undefined,
      },
    },
  };
}

function relayout(clips: ManifestClip[]): { videos: ManifestClip[]; audios: ManifestClip[] } {
  const place = (list: ManifestClip[]) => {
    let cursor = 0;
    return [...list]
      .sort((a, b) => a.start - b.start)
      .map((clip) => {
        const next = { ...clip, start: cursor, grade: clip.grade ?? { contrast: 1, saturation: 1, sharpen: 0 } };
        cursor += durationOf(clip);
        return next;
      });
  };
  return {
    videos: place(clips.filter((clip) => clip.track === "video")),
    audios: place(clips.filter((clip) => clip.track === "audio")),
  };
}

function durationOf(clip: ManifestClip): number {
  return Math.max(0, clip.outPoint - clip.inPoint);
}

export function deliverySize(aspect: AspectId): { w: number; h: number } {
  if (aspect === "1:1") return { w: 1080, h: 1080 };
  if (aspect === "9:16") return { w: 1080, h: 1920 };
  return { w: 1920, h: 1080 };
}

function scaledSize(size: { w: number; h: number }, delivery: JobManifest["delivery"]): { w: number; h: number } {
  if (delivery !== "2160") return size;
  return { w: size.w * 2, h: size.h * 2 };
}

function num(value: number): string {
  return (Math.round(value * 1000) / 1000).toString();
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}
