"""Render song shots on a spot GPU with LTX-2.5. Stand-ins are opt-in for local checks."""
import json
import os
import shutil
import subprocess
import sys
import tempfile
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


def try_ltx(shot, dest, take):
    if not weights_ready():
        return False
    duration = max(0.5, min(5.0, float(shot.get("duration") or 1)))
    frames = int(round(duration * 24)) + 1
    still = Path(str(dest) + ".png")
    run(
        "ffmpeg", "-nostdin", "-loglevel", "error", "-y",
        "-f", "lavfi", "-i", "color=c=0x1424b8:s=1280x704:d=0.04:r=24",
        "-frames:v", "1", str(still),
    )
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
