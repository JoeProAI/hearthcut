#!/usr/bin/env python3
"""HearthCut ComfyUI + FFmpeg worker.

Runs inside a Daytona spot sandbox. The job file is server-built: this process
refuses any command that is not ffmpeg, posts the ComfyUI workflow when
COMFY_URL is set, and writes output/result.json.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "output"


def ensure_ffmpeg() -> None:
    if shutil.which("ffmpeg"):
        return
    if hasattr(os, "geteuid") and os.geteuid() != 0:
        raise SystemExit("ffmpeg is missing and this user cannot install it")
    env = {**os.environ, "DEBIAN_FRONTEND": "noninteractive"}
    subprocess.run(["apt-get", "update"], check=False, env=env)
    subprocess.run(
        ["apt-get", "install", "-y", "ffmpeg", "fonts-dejavu-core"],
        check=True,
        env=env,
    )


def run_ffmpeg(argv: list[str]) -> None:
    if not argv or argv[0] != "ffmpeg":
        raise SystemExit("refusing a command that is not ffmpeg")
    if any("\x00" in arg for arg in argv):
        raise SystemExit("refusing a null byte in an ffmpeg argument")
    subprocess.run(argv, check=True)


def post_comfy(url: str, workflow: dict) -> dict:
    payload = json.dumps(workflow).encode("utf-8")
    request = urllib.request.Request(
        url.rstrip("/") + "/prompt",
        data=payload,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(request, timeout=180) as response:
        body = response.read().decode("utf-8")
        return json.loads(body) if body else {"status": response.status}


def main() -> None:
    plan_path = Path(sys.argv[1] if len(sys.argv) > 1 else "job.json")
    plan = json.loads(plan_path.read_text(encoding="utf-8"))
    OUT.mkdir(parents=True, exist_ok=True)
    ensure_ffmpeg()
    comfy = plan.get("comfy") or {}
    workflow = comfy.get("workflow")
    url = os.environ.get("COMFY_URL", "").strip()
    comfy_status: dict = {"posted": False}
    if workflow:
        (OUT / "workflow.json").write_text(json.dumps(workflow, indent=2), encoding="utf-8")
    if comfy.get("enabled") and url and workflow:
        try:
            comfy_status = {"posted": True, "response": post_comfy(url, workflow)}
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError, OSError) as exc:
            comfy_status = {"posted": False, "error": str(exc)}
    elif comfy.get("enabled"):
        comfy_status = {"posted": False, "reason": "COMFY_URL unset; workflow left in output/workflow.json"}
    else:
        comfy_status = {"posted": False, "reason": "no Comfy GPU stage enabled"}
    for command in plan.get("commands") or []:
        if not isinstance(command, list):
            raise SystemExit("ffmpeg command must be an argument list")
        run_ffmpeg([str(part) for part in command])
    result = {
        "ok": True,
        "comfy": comfy_status,
        "outputs": sorted(path.name for path in OUT.iterdir()),
    }
    (OUT / "result.json").write_text(json.dumps(result, indent=2), encoding="utf-8")
    print(json.dumps(result), flush=True)


if __name__ == "__main__":
    try:
        main()
    except subprocess.CalledProcessError as exc:
        error = {"ok": False, "error": f"ffmpeg exited {exc.returncode}"}
        try:
            OUT.mkdir(parents=True, exist_ok=True)
            (OUT / "result.json").write_text(json.dumps(error), encoding="utf-8")
        except OSError:
            pass
        print(json.dumps(error), file=sys.stderr)
        raise SystemExit(exc.returncode or 1)
