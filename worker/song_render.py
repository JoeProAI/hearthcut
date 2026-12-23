"""Render song shots on a spot GPU with LTX-2.5. Stand-ins are opt-in for local checks."""
import base64
import json
import os
import re
import shutil
import struct
import subprocess
import sys
import tempfile
import urllib.parse
import zlib
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

WEIGHT_ROOT = Path("/weights")
WEIGHTS = {
    "transformer": "diffusion_models/ltx-2.5-22b-distilled-transformer-bf16",
    "text-encoder": "text_encoders/gemma4-12b-with-proj-ltx-2.5-bf16",
    "video-vae": "vae/ltx-2.5-video-vae-bf16",
    "audio-vae": "vae/ltx-2.5-audio-vae-bf16",
    "spatial-upsampler": "latent_upscale_models/ltx-2.5-latent-spatial-upscaler-x2-bf16-1.0",
}


def run(*args):
    subprocess.run(list(map(str, args)), check=True)


def lavfi(shot, dest, hybrid):
    colors = {
        "intro": "0x1424b8",
        "verse": "0x1b3a6b",
        "chorus": "0x9a3412",
        "drop": "0x7f1d1d",
        "outro": "0x0f172a",
    }
    duration = max(0.4, float(shot.get("duration") or 1))
    vf = "eq=contrast=1.08:saturation=1.06,noise=alls=6:allf=t,format=yuv420p" if hybrid else "format=yuv420p"
    run(
        "ffmpeg", "-nostdin", "-loglevel", "error", "-y",
        "-f", "lavfi", "-i", f"color=c={colors.get(shot.get('section'), '0x172554')}:s=1280x720:d={duration}:r=24",
        "-vf", vf, "-an", "-c:v", "libx264", "-pix_fmt", "yuv420p", dest,
    )


def stage_weight(source):
    cache = Path(os.environ.get("STUDIO_LOCAL_WEIGHTS", "/tmp/studio-weights")).absolute()
    target = cache / source.relative_to(WEIGHT_ROOT)
    size = source.stat().st_size
    if target.is_file() and target.stat().st_size == size:
        return target
    target.parent.mkdir(parents=True, exist_ok=True)
    with source.open("rb") as src:
        tmp = tempfile.NamedTemporaryFile(dir=target.parent, delete=False)
        try:
            with tmp:
                shutil.copyfileobj(src, tmp, length=16 * 1024 * 1024)
                if tmp.tell() != size:
                    raise OSError(f"Incomplete copy of {source}")
            os.replace(tmp.name, target)
        finally:
            Path(tmp.name).unlink(missing_ok=True)
    return target


def weights_ready():
    return all((WEIGHT_ROOT / (name + ".safetensors")).is_file() for name in WEIGHTS.values())


def keyframe_bytes(shot):
    keyframe = str(shot.get("keyframe") or "")
    if not keyframe.startswith("data:image/") or "," not in keyframe:
        return None
    header, payload = keyframe.split(",", 1)
    if ";base64" in header:
        return base64.b64decode(payload)
    return urllib.parse.unquote_to_bytes(payload)


def palette_png(shot, still):
    keyframe = urllib.parse.unquote(str(shot.get("keyframe") or ""))
    match = re.search(r"rgb\((\d+),(\d+),(\d+)\)", keyframe)
    color = tuple(int(match.group(i)) for i in (1, 2, 3)) if match else (20, 36, 184)
    width, height = 1280, 704
    row = b"\x00" + bytes(color) * width
    raw = row * height

    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    still.write_bytes(
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(raw, 9))
        + chunk(b"IEND", b"")
    )


def write_still(shot, still):
    raw = keyframe_bytes(shot)
    if raw:
        source = Path(str(still) + ".src")
        source.write_bytes(raw)
        try:
            run(
                "ffmpeg", "-nostdin", "-loglevel", "error", "-y",
                "-i", str(source),
                "-vf", "scale=1280:704:force_original_aspect_ratio=increase,crop=1280:704",
                "-frames:v", "1", str(still),
            )
        except (subprocess.CalledProcessError, OSError):
            still.unlink(missing_ok=True)
        finally:
            source.unlink(missing_ok=True)
        if still.is_file() and still.stat().st_size > 0:
            return
        palette_png(shot, still)
        return
    run(
        "ffmpeg", "-nostdin", "-loglevel", "error", "-y",
        "-f", "lavfi", "-i", "color=c=0x1424b8:s=1280x704:d=0.04:r=24",
        "-frames:v", "1", str(still),
    )


def try_ltx(shot, dest, take):
    if not weights_ready():
        return False
    duration = max(0.5, min(5.0, float(shot.get("duration") or 1)))
    frames = int(round(duration * 24)) + 1
    still = Path(str(dest) + ".png")
    write_still(shot, still)
    args = ["/opt/ltx/.venv/bin/python", "-m", "ltx_pipelines.distilled"]
    sources = [WEIGHT_ROOT / (name + ".safetensors") for name in WEIGHTS.values()]
    with ThreadPoolExecutor(max_workers=3) as pool:
        for flag, path in zip(WEIGHTS, pool.map(stage_weight, sources)):
            args.extend(["--" + flag + "-path", str(path)])
    prompt = str(shot.get("prompt") or "cinematic music video shot, same lead")
    run(
        *args,
        "--image", str(still), 0, 1,
        "--width", 1280, "--height", 704, "--frame-rate", 24, "--num-frames", frames,
        "--offload", "none", "--prompt", f"{prompt} Take {take + 1}.",
        "--output-path", str(dest),
    )
    still.unlink(missing_ok=True)
    return dest.is_file() and dest.stat().st_size > 0


def main():
    job = json.loads(Path(sys.argv[1] if len(sys.argv) > 1 else "job.json").read_text(encoding="utf8"))
    out = Path("output")
    out.mkdir(exist_ok=True)
    hybrid = job.get("pipeline") == "hybrid"
    standin = os.environ.get("SONG_ALLOW_STANDIN") == "1"
    rendered = []
    for shot in job.get("shots") or []:
        takes = []
        for take in range(int(job.get("takes") or 3)):
            dest = out / f"{shot['id']}-take-{take + 1}.mp4"
            if not try_ltx(shot, dest, take):
                if not standin:
                    raise SystemExit("Incomplete LTX-2.5 weight volume")
                lavfi(shot, dest, hybrid)
            takes.append(str(dest))
        rendered.append({"id": shot["id"], "takes": takes})
    result = {"ok": True, "pipeline": job.get("pipeline"), "shots": rendered, "gpu": os.environ.get("NVIDIA_VISIBLE_DEVICES", "")}
    (out / "result.json").write_text(json.dumps(result), encoding="utf8")


if __name__ == "__main__":
    main()
