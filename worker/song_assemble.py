"""Assemble beat-locked shots, optional SeedVR2/RIFE polish, loudnorm, 16:9 and 9:16."""
import json
import subprocess
import sys
from pathlib import Path


def run(*args):
    subprocess.run(list(map(str, args)), check=True)


def polish(clip, dest, hybrid):
    source = Path(clip)
    current = source
    if hybrid and Path("/opt/seed/inference_cli.py").is_file() and Path("/weights/seed/seedvr2_ema_3b_fp16.safetensors").is_file():
        upscaled = dest.with_suffix(".seed.mp4")
        run(
            "python3", "/opt/seed/inference_cli.py", str(current), "--resolution", 1440,
            "--max_resolution", 2560, "--batch_size", 33, "--model_dir", "/weights/seed",
            "--dit_model", "seedvr2_ema_3b_fp16.safetensors", "--output", str(upscaled),
        )
        current = upscaled
    if hybrid and Path("/opt/finish/rife.py").is_file():
        interpolated = dest.with_suffix(".rife.mp4")
        run("python3", "/opt/finish/rife.py", str(current), str(interpolated))
        current = interpolated
    vf = "scale=1280:720,fps=24,eq=contrast=1.08:saturation=1.05,noise=alls=5:allf=t" if hybrid else "scale=1280:720,fps=24"
    run("ffmpeg", "-nostdin", "-loglevel", "error", "-y", "-i", str(current), "-vf", vf, "-an", "-c:v", "libx264", "-pix_fmt", "yuv420p", str(dest))


def main():
    job = json.loads(Path(sys.argv[1] if len(sys.argv) > 1 else "job.json").read_text(encoding="utf8"))
    out = Path("output")
    out.mkdir(exist_ok=True)
    hybrid = job.get("pipeline") == "hybrid" or job.get("hybrid") is True
    clips = []
    for index, clip in enumerate(job.get("clips") or []):
        polished = out / f"shot-{index:02d}.mp4"
        polish(clip, polished, hybrid)
        clips.append(polished)
    listing = out / "concat.txt"
    listing.write_text("".join(f"file '{Path(clip).resolve()}'\n" for clip in clips), encoding="utf8")
    master = out / "master-16x9.mp4"
    audio = job.get("audio")
    vf = "scale=1280:720,fps=24,eq=contrast=1.08:saturation=1.05,noise=alls=5:allf=t" if hybrid else "scale=1280:720,fps=24"
    cmd = ["ffmpeg", "-nostdin", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", str(listing)]
    if audio:
        cmd += ["-i", audio, "-filter_complex", f"[0:v]{vf}[v];[1:a]loudnorm=I=-14:LRA=11:TP=-1.5[a]", "-map", "[v]", "-map", "[a]", "-shortest"]
    else:
        cmd += ["-vf", vf]
    cmd += ["-c:v", "libx264", "-c:a", "aac", "-movflags", "+faststart", str(master)]
    run(*cmd)
    vertical = out / "master-9x16.mp4"
    run(
        "ffmpeg", "-nostdin", "-loglevel", "error", "-y", "-i", str(master),
        "-vf", "scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280",
        "-c:v", "libx264", "-c:a", "copy", "-movflags", "+faststart", str(vertical),
    )
    (out / "result.json").write_text(json.dumps({"ok": True, "exports": [str(master), str(vertical)]}), encoding="utf8")


if __name__ == "__main__":
    main()
