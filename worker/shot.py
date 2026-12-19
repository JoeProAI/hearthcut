"""Run one trimmed shot. Only server-issued object capabilities cross the boundary."""
import json
import subprocess
import sys
import urllib.request
from pathlib import Path

WEIGHTS = {
    "transformer": "diffusion_models/ltx-2.5-22b-distilled-transformer-bf16",
    "text-encoder": "text_encoders/gemma4-12b-with-proj-ltx-2.5-bf16",
    "video-vae": "vae/ltx-2.5-video-vae-bf16",
    "audio-vae": "vae/ltx-2.5-audio-vae-bf16",
    "spatial-upsampler": "latent_upscale_models/ltx-2.5-latent-spatial-upscaler-x2-bf16-1.0",
}


def run(*args):
    subprocess.run(list(map(str, args)), check=True)


def ff(*args):
    run("ffmpeg", "-nostdin", "-loglevel", "error", "-y", "-protocol_whitelist", "file,pipe", *args)


def put(url, path):
    request = urllib.request.Request(url, Path(path).read_bytes(), {"If-None-Match": "*"}, method="PUT")
    with urllib.request.urlopen(request, timeout=120):
        pass


def generate(job):
    w, h = (1920, 1088) if job["hd"] else (1280, 704)
    last = job["seconds"] * 24
    args = ["/opt/ltx/.venv/bin/python", "-m", "ltx_pipelines.distilled"]
    for flag, name in WEIGHTS.items():
        path = Path("/weights", name + ".safetensors")
        if not path.is_file():
            raise RuntimeError("Incomplete weight volume")
        args.extend(["--" + flag + "-path", path])
    for i, source in enumerate(job["inputs"]):
        t = source["start"] if i or job["action"] == "Retake" else max(source["start"], source["end"] - .05)
        frame = f"still{i}.png"
        ff("-ss", t, "-i", f"input{i}", "-frames:v", 1, "-vf",
           f"scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h}", frame)
        args.extend(["--image", frame, last if i else 0, 1])
    run(*args, "--width", w, "--height", h, "--frame-rate", 24, "--num-frames", last + 1,
        "--offload", "none", "--prompt", job["prompt"], "--output-path", "pass.mp4")


def finish(job):
    # Bound the finish pass to the measured 720p source envelope.
    ff("-ss", job["inputs"][0]["start"], "-i", "input0", "-t", job["seconds"],
       "-vf", "fps=30,scale='if(gt(iw,ih),1280,720)':'if(gt(iw,ih),720,1280)':force_original_aspect_ratio=decrease:force_divisible_by=2",
       "-c:v", "libx264", "-crf", 14, "-c:a", "aac", "trim.mp4")
    if job["action"] == "SeedVR2":
        run("python3", "/opt/seed/inference_cli.py", "trim.mp4", "--resolution", 1440,
            "--max_resolution", 2560, "--batch_size", 33, "--model_dir", "/weights/seed",
            "--dit_model", "seedvr2_ema_3b_fp16.safetensors", "--output", "enhanced.mp4")
    else:
        adapter = "rife.py" if job["action"] == "RIFE" else "flash.py"
        run("python3" if adapter == "rife.py" else "/opt/flash/.venv/bin/python", "/opt/finish/" + adapter, "trim.mp4", "enhanced.mp4")
    ff("-i", "enhanced.mp4", "-i", "trim.mp4", "-map", "0:v", "-map", "1:a?", "-c", "copy", "pass.mp4")


def progress(job, stage):
    config = job.get("progress")
    if not config or not config.get("url") or not config.get("anon"):
        return
    body = {"messages": [{"topic": config["topic"], "event": "stage", "payload": {"stage": stage}}]}
    headers = {"apikey": config["anon"], "Content-Type": "application/json"}
    try:
        request = urllib.request.Request(config["url"].rstrip("/") + "/realtime/v1/api/broadcast",
                                         json.dumps(body).encode(), headers)
        urllib.request.urlopen(request, timeout=3).close()
    except OSError:
        pass


def main(job):
    progress(job, "Preparing shot")
    if job["resume"]:
        urllib.request.urlretrieve(job["resume"], "pass.mp4")
    else:
        for i, source in enumerate(job["inputs"]):
            urllib.request.urlretrieve(source["url"], f"input{i}")
        progress(job, "Running model")
        if job["action"] in ("Retake", "Extend", "Bridge"):
            generate(job)
        else:
            finish(job)
        put(job["save"], "pass.mp4")
    progress(job, "Finishing pass")
    filters = ["-vf", "drawtext=text=studio.dollargif.com:x=w-tw-24:y=h-th-24:fontsize=26:fontcolor=white:box=1:boxcolor=black@0.65"] if job["mark"] else []
    ff("-i", "pass.mp4", "-t", job["seconds"], *filters, "-c:v", "libx264", "-crf", 15,
       "-pix_fmt", "yuv420p", "-c:a", "aac", "-movflags", "+faststart", "result.mp4")
    progress(job, "Saving clip")
    put(job["put"], "result.mp4")
    Path("output/result.json").write_text('{"complete":true}')


if __name__ == "__main__":
    main(json.loads(Path(sys.argv[1]).read_text()))
