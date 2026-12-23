"""Assemble beat-locked shots, loudness-normalize audio, export 16:9 and 9:16."""
import json
import subprocess
import sys
from pathlib import Path


def run(*args):
    subprocess.run(list(map(str, args)), check=True)


def main():
    job = json.loads(Path(sys.argv[1] if len(sys.argv) > 1 else "job.json").read_text(encoding="utf8"))
    out = Path("output")
    out.mkdir(exist_ok=True)
    clips = job.get("clips") or []
    listing = out / "concat.txt"
    listing.write_text("".join(f"file '{Path(clip).resolve()}'\n" for clip in clips), encoding="utf8")
    master = out / "master-16x9.mp4"
    audio = job.get("audio")
    hybrid = job.get("pipeline") == "hybrid"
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
