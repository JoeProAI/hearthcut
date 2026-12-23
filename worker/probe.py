"""Run in a private Studio image with /weights mounted. No cloud or account access required."""
import argparse
import json
import os
from pathlib import Path
import shutil
import tempfile
import time

import shot


def probe(source, recipe, seconds, destination):
    if destination.exists():
        raise FileExistsError(destination)
    started = time.monotonic()
    current = Path.cwd()
    with tempfile.TemporaryDirectory() as folder:
        try:
            os.chdir(folder)
            os.symlink(source, "input0")
            shot.finish({"action": recipe, "comfy": True, "seconds": seconds, "inputs": [{"start": 0}]})
            shot.ff("-i", "pass.mp4", "-t", seconds, "-c:v", "libx264", "-pix_fmt", "yuv420p",
                    "-c:a", "aac", "-movflags", "+faststart", "check.mp4")
            shot.ff("-xerror", "-i", "check.mp4", "-f", "null", "-")
            with open("check.mp4", "rb") as src, destination.open("xb") as dst:
                shutil.copyfileobj(src, dst)
        finally:
            os.chdir(current)
    print(json.dumps({"recipe": recipe, "elapsed": round(time.monotonic() - started, 2),
                      "bytes": destination.stat().st_size}))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--recipe", choices=["RIFE", "SeedVR2"], default="RIFE")
    parser.add_argument("--seconds", type=int, choices=range(1, 6), default=2)
    args = parser.parse_args()
    probe(args.source.resolve(strict=True), args.recipe, args.seconds, args.output.resolve())
