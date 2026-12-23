"""Run one trimmed shot. Only server-issued object capabilities cross the boundary."""
import json
import math
import os
import re
import shutil
import signal
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from fractions import Fraction
import subprocess
import sys
import urllib.request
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


def ff(*args):
    run("ffmpeg", "-nostdin", "-loglevel", "error", "-y", "-protocol_whitelist", "file,pipe", *args)


def put(url, path):
    request = urllib.request.Request(url, Path(path).read_bytes(), {"If-None-Match": "*"}, method="PUT")
    with urllib.request.urlopen(request, timeout=120):
        pass


def reference_frame(source, frame, start, end, width, height, last=False):
    # Preserve presentation timestamps at the exclusive cut, including VFR gaps.
    output = Path(frame)
    output.unlink(missing_ok=True)
    filters = f"settb=AVTB,trim=start={start}:end={end},scale={width}:{height}:force_original_aspect_ratio=increase,crop={width}:{height}"
    options = ["-update", "1"] if last else ["-frames:v", "1"]
    # Start near the cut for long clips. Widen the search across sparse VFR tails.
    window = 1
    while True:
        seek = max(start, end - window) if last else start
        ff("-ss", seek, "-copyts", "-start_at_zero", "-i", source,
           "-vf", filters, "-fps_mode", "passthrough", "-compression_level", "0", *options, frame)
        if output.is_file() and output.stat().st_size:
            return
        if seek == start:
            raise RuntimeError("No reference frame in the selected trim")
        window *= 2


def stage_weight(source):
    """Stream from the FUSE mount so safetensors can mmap a local file."""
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


def generate(job):
    w, h = (1920, 1088) if job["hd"] else (1280, 704)
    last = job["seconds"] * 24
    args = ["/opt/ltx/.venv/bin/python", "-m", "ltx_pipelines.distilled"]
    sources = [WEIGHT_ROOT / (name + ".safetensors") for name in WEIGHTS.values()]
    if not all(path.is_file() for path in sources):
        raise RuntimeError("Incomplete weight volume")
    with ThreadPoolExecutor(max_workers=3) as pool:
        for flag, path in zip(WEIGHTS, pool.map(stage_weight, sources)):
            args.extend(["--" + flag + "-path", path])
    for i, source in enumerate(job["inputs"]):
        if job["action"] == "ImageVideo":
            ff("-i", "input0", "-frames:v", 1, "-vf",
               f"scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h}", "still0.png")
            args.extend(["--image", "still0.png", 0, 1])
            continue
        frame = f"still{i}.png"
        reference_frame(f"input{i}", frame, source["start"], source["end"], w, h,
                        last=i == 0 and job["action"] in ("Extend", "Bridge"))
        args.extend(["--image", frame, last if i else 0, 1])
    run(*args, "--width", w, "--height", h, "--frame-rate", 24, "--num-frames", last + 1,
        "--offload", "none", "--prompt", job["prompt"], "--output-path", "pass.mp4")


COMFY = "http://127.0.0.1:8188"


def graph(action):
    if action not in ("RIFE", "SeedVR2"):
        raise ValueError("Unsupported ComfyUI action")
    return {"prompt": {
        "1": {"class_type": "StudioSource", "inputs": {"recipe": action}},
        "2": {"class_type": "StudioFinish", "inputs": {"shot": ["1", 0]}},
        "3": {"class_type": "StudioOutput", "inputs": {"video": ["2", 0]}},
    }}


def api(path, data=None):
    body = json.dumps(data).encode() if data is not None else None
    req = urllib.request.Request(COMFY + path, body, {"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=5) as resp:
        return json.loads(resp.read(1024 * 1024))


def image_graph(prompt):
    # Only the positive text varies. No client graph, filenames or model overrides.
    def node(kind, **inputs):
        return {"class_type": kind, "inputs": inputs}
    return {"prompt": {
        "1": node("CheckpointLoaderSimple", ckpt_name="sd_xl_base_1.0.safetensors"),
        "2": node("CLIPTextEncode", text=prompt, clip=["1", 1]),
        "3": node("CLIPTextEncode", text="", clip=["1", 1]),
        "4": node("EmptyLatentImage", width=1024, height=1024, batch_size=1),
        "5": node("KSampler", model=["1", 0], positive=["2", 0], negative=["3", 0],
                  latent_image=["4", 0], seed=int.from_bytes(os.urandom(6), "big"),
                  steps=25, cfg=7.0, sampler_name="euler", scheduler="normal", denoise=1.0),
        "6": node("VAEDecode", samples=["5", 0], vae=["1", 2]),
        "7": node("SaveImage", images=["6", 0], filename_prefix="studio"),
    }}


def generate_image(job):
    root = Path.cwd()
    checkpoint = WEIGHT_ROOT / "checkpoints/sd_xl_base_1.0.safetensors"
    if not checkpoint.is_file():
        raise RuntimeError("Missing SDXL checkpoint")
    cache = stage_weight(checkpoint).parent.parent
    config = root / "models.yaml"
    config.write_text(f"studio:\n  base_path: {json.dumps(str(cache))}\n  checkpoints: checkpoints/\n")
    out = root / "stills"
    out.mkdir(exist_ok=True)
    server = subprocess.Popen(
        ["/opt/comfy/.venv/bin/python", "main.py", "--listen", "127.0.0.1", "--port", "8188",
         "--disable-auto-launch", "--extra-model-paths-config", str(config), "--output-directory", str(out)],
        cwd="/opt/comfy", start_new_session=True)
    try:
        name = wait_render(job, server)
        source = out / name
        if source.is_symlink() or not source.is_file():
            raise RuntimeError("Invalid generated file")
        ff("-i", source, *watermark(job), "-frames:v", 1, "result.png")
        put(job["put"], "result.png")
        Path("output/result.json").write_text('{"complete":true}')
    finally:
        stop_server(server)


def wait_render(job, server):
    still = job["action"] == "TextImage"
    payload = image_graph(job["prompt"]) if still else graph(job["action"])
    deadline = time.monotonic() + 65
    while True:
        if server.poll() is not None or time.monotonic() >= deadline:
            raise RuntimeError("ComfyUI startup failed")
        try:
            api("/system_stats")
            break
        except OSError:
            time.sleep(.5)
    progress(job, "Submitting ComfyUI workflow")
    accepted = api("/prompt", payload)
    pid = accepted.get("prompt_id")
    if accepted.get("node_errors") or not isinstance(pid, str) or not re.fullmatch("[a-zA-Z0-9_-]{1,80}", pid):
        raise RuntimeError("ComfyUI rejected the workflow")
    progress(job, "Rendering " + job["action"] + " in ComfyUI")
    deadline = time.monotonic() + (510 if job["action"] == "SeedVR2" else 220 if still else 80)
    while time.monotonic() < deadline and server.poll() is None:
        record = api("/history/" + pid).get(pid)
        if record:
            status = record.get("status", {})
            if status.get("status_str") != "success" or status.get("completed") is not True:
                raise RuntimeError("ComfyUI execution failed")
            if still:
                images = record.get("outputs", {}).get("7", {}).get("images", [])
                if (len(images) != 1 or images[0].get("type") != "output" or images[0].get("subfolder") != ""
                        or not re.fullmatch(r"studio_[0-9]+_?\.png", images[0].get("filename", ""))):
                    raise RuntimeError("Unexpected generated image")
                return images[0]["filename"]
            # The graph and worker share a private directory. Never follow a returned path.
            if record.get("outputs", {}).get("3", {}).get("studio") != ["enhanced.mp4"]:
                raise RuntimeError("ComfyUI returned an unexpected output")
            return
        time.sleep(1)
    raise RuntimeError("ComfyUI stopped or timed out")


def validate_render(job):
    info = json.loads(subprocess.check_output([
        "ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
        "stream=width,height,avg_frame_rate,duration", "-of", "json", "enhanced.mp4"
    ]))["streams"][0]
    seconds = float(info["duration"])
    if not math.isfinite(seconds) or abs(seconds - job["seconds"]) > .12:
        raise RuntimeError("Incomplete render")
    if job["action"] == "RIFE" and abs(Fraction(info["avg_frame_rate"]) - 60) > .1:
        raise RuntimeError("Expected a 60 fps render")
    if job["action"] == "SeedVR2" and max(info["width"], info["height"]) < 1440:
        raise RuntimeError("Expected an upscaled render")


def comfy_finish(job):
    progress(job, "Starting private ComfyUI")
    Path("enhanced.mp4").unlink(missing_ok=True)
    server = subprocess.Popen(
        ["/opt/comfy/.venv/bin/python", "main.py", "--listen", "127.0.0.1", "--port", "8188",
         "--cpu", "--disable-auto-launch"],
        cwd="/opt/comfy", env={**os.environ, "STUDIO_JOB_DIR": str(Path.cwd())}, start_new_session=True)
    try:
        wait_render(job, server)
        progress(job, "Checking rendered frames")
        validate_render(job)
    finally:
        stop_server(server)


def stop_server(server):
    try:
        os.killpg(server.pid, signal.SIGTERM)
        server.wait(timeout=5)
    except subprocess.TimeoutExpired:
        os.killpg(server.pid, signal.SIGKILL)
        server.wait()
    except ProcessLookupError:
        server.wait()


def finish(job):
    # Bound the finish pass to the measured 720p source envelope.
    ff("-ss", job["inputs"][0]["start"], "-i", "input0", "-t", job["seconds"],
       "-vf", "fps=30,scale='if(gt(iw,ih),1280,720)':'if(gt(iw,ih),720,1280)':force_original_aspect_ratio=decrease:force_divisible_by=2",
       "-c:v", "libx264", "-crf", 14, "-c:a", "aac", "trim.mp4")
    if job.get("comfy"):
        comfy_finish(job)
    elif job["action"] == "SeedVR2":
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


def watermark(job):
    return ["-vf", "drawtext=text=studio.dollargif.com:x=w-tw-24:y=h-th-24:fontsize=26:fontcolor=white:box=1:boxcolor=black@0.65"] if job["mark"] else []


def fits_direction(tokenizer, text, limit):
    # Match LTXGemmaTokenizer's leading BOS, but inspect the untruncated input.
    ids = tokenizer(text.strip(), padding=False, truncation=False)["input_ids"]
    return len(ids) + int(not ids or ids[0] != tokenizer.bos_token_id) <= limit


def check_direction():
    from ltx_core.text_encoders.gemma.gemma_assets import (
        GemmaAssets, TOKENIZER_MAX_LENGTH, build_gemma_hf_tokenizer,
    )
    assets = GemmaAssets.load(WEIGHT_ROOT / (WEIGHTS["text-encoder"] + ".safetensors"))
    tokenizer = build_gemma_hf_tokenizer(assets)
    if not fits_direction(tokenizer, sys.stdin.read(), TOKENIZER_MAX_LENGTH):
        sys.exit(42)


def main(job):
    if job["action"] == "TextImage":
        return generate_image(job)
    progress(job, "Preparing shot")
    if job["resume"]:
        urllib.request.urlretrieve(job["resume"], "pass.mp4")
    else:
        if job["action"] in ("Retake", "Extend", "Bridge", "TextVideo", "ImageVideo"):
            # Only the model environment has the exact embedded Gemma vocabulary.
            check = subprocess.run(["/opt/ltx/.venv/bin/python", __file__, "--check-direction"],
                                   input=job["prompt"], text=True)
            if check.returncode == 42:
                Path("output/result.json").write_text('{"error":"LTX_PROMPT_TOO_LONG"}')
                return
            check.check_returncode()
        for i, source in enumerate(job["inputs"]):
            urllib.request.urlretrieve(source["url"], f"input{i}")
        progress(job, "Running model")
        if job["action"] in ("Retake", "Extend", "Bridge", "TextVideo", "ImageVideo"):
            generate(job)
        else:
            finish(job)
        put(job["save"], "pass.mp4")
    progress(job, "Finishing pass")
    filters = watermark(job)
    if job["action"] in ("TextVideo", "ImageVideo"):
        vf = "scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,setsar=1"
        filters = ["-vf", vf + ("," + filters[1] if filters else "")]
    ff("-i", "pass.mp4", "-t", job["seconds"], *filters, "-c:v", "libx264", "-crf", 15,
       "-pix_fmt", "yuv420p", "-c:a", "aac", "-movflags", "+faststart", "result.mp4")
    progress(job, "Saving clip")
    put(job["put"], "result.mp4")
    Path("output/result.json").write_text('{"complete":true}')


if __name__ == "__main__":
    if sys.argv[1] == "--check-direction":
        check_direction()
    else:
        main(json.loads(Path(sys.argv[1]).read_text()))
