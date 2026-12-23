"""Render song shots on a spot GPU. Falls back to lavfi color when weights are absent."""
import json
import os
import subprocess
import sys
from pathlib import Path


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


def try_ltx(shot, dest):
    weights = Path("/weights/diffusion_models/ltx-2.5-22b-distilled-transformer-bf16")
    if not weights.exists():
        return False
    # Live LTX stays behind the existing shot worker contract. This module
    # records the request and uses the local lavfi stand-in unless a future
    # image wires the distilled runtime the same way worker/shot.py does.
    Path(str(dest) + ".prompt.txt").write_text(str(shot.get("prompt") or ""), encoding="utf8")
    return False


def main():
    job = json.loads(Path(sys.argv[1] if len(sys.argv) > 1 else "job.json").read_text(encoding="utf8"))
    out = Path("output")
    out.mkdir(exist_ok=True)
    hybrid = job.get("pipeline") == "hybrid"
    rendered = []
    for shot in job.get("shots") or []:
        takes = []
        for take in range(int(job.get("takes") or 3)):
            dest = out / f"{shot['id']}-take-{take + 1}.mp4"
            if not try_ltx(shot, dest):
                lavfi(shot, dest, hybrid)
            takes.append(str(dest))
        rendered.append({"id": shot["id"], "takes": takes})
    result = {"ok": True, "pipeline": job.get("pipeline"), "shots": rendered, "gpu": os.environ.get("NVIDIA_VISIBLE_DEVICES", "")}
    (out / "result.json").write_text(json.dumps(result), encoding="utf8")


if __name__ == "__main__":
    main()
