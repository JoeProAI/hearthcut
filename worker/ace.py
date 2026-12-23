"""Private ACE Step 1.5 worker. No provider credentials or user footage."""
import json
import os
import re
import shutil
from pathlib import Path
import subprocess
import sys
import tarfile
import time
import urllib.request

REV = "2e59c9d00d62c86ddb3d3b779203a20663f001f7"
HERE = Path.cwd()
ROOT = HERE / "ace"
START = time.monotonic()


def execute(stage, command, **kwargs):
    proc = subprocess.run(command, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, **kwargs)
    if proc.returncode:
        text = proc.stdout.decode("utf8", "ignore")[-1200:]
        text = re.sub(r"https?://\S+|[A-Za-z0-9_=]{30,}", "[redacted]", text)
        print("ACE_STAGE", stage, text, flush=True)
        raise RuntimeError(stage)


def setup():
    # Use a local runtime for code. Only the model cache persists.
    if not Path("/weights").is_dir():
        raise RuntimeError("volume")
    execute("pip", [sys.executable, "-m", "pip", "install", "--target", "tools", "-q", "uv==0.9.26"])
    url = "https://codeload.github.com/ACE-Music/ACE-Step-1.5/tar.gz/" + REV
    urllib.request.urlretrieve(url, "source.tar.gz")
    with tarfile.open("source.tar.gz") as archive:
        archive.extractall(filter="data")
        Path(archive.getnames()[0].split("/")[0]).rename(ROOT)
    os.environ["UV_HTTP_TIMEOUT"]="150"
    os.environ["UV_LINK_MODE"]="copy"
    execute("sync", [HERE / "tools/bin/uv", "sync", "--frozen", "--no-dev", "--python", "3.11"],
                   cwd=ROOT)
    checkpoint = ROOT / "checkpoints"
    checkpoint.mkdir(exist_ok=True)
    os.environ["HF_HUB_DOWNLOAD_TIMEOUT"]="120"
    os.environ["HF_HUB_DISABLE_XET"]="1"
    os.environ["ACESTEP_CHECKPOINTS_DIR"] = str(checkpoint)
    os.environ["PYTHONPATH"] = str(ROOT)
    os.environ["GRADIO_ANALYTICS_ENABLED"] = "False"
    execute("render", [ROOT / ".venv/bin/python", Path(__file__).resolve(), "render"])


def render():
    import numpy as np
    import soundfile as sf
    from huggingface_hub import snapshot_download
    from acestep.handler import AceStepHandler
    from acestep.inference import GenerationConfig, GenerationParams, generate_music

    job = json.loads((HERE / "job.json").read_text())
    target = Path(os.environ["ACESTEP_CHECKPOINTS_DIR"])
    cache=Path("/weights/ace15-v2")
    if (cache / "ready").is_file():
        shutil.copytree(cache, target, dirs_exist_ok=True, copy_function=shutil.copyfile)
    else:
        snapshot_download("ACE-Music/Ace-Step1.5", local_dir=str(target),
                          allow_patterns=["vae/*", "Qwen3-Embedding-0.6B/*", "acestep-v15-turbo/*",
                                          "acestep-5Hz-lm-1.7B/*"], max_workers=4)
    handler = AceStepHandler()
    status, ok = handler.initialize_service(project_root=str(ROOT), config_path="acestep-v15-turbo",
                                            device="cuda", use_flash_attention=False)
    if not ok:
        raise RuntimeError("init")
    params = GenerationParams(caption=job["prompt"], duration=max(10, job["seconds"]),
                              lyrics=job["lyrics"] or "[Instrumental]", instrumental=not job["lyrics"],
                              bpm=job["bpm"], seed=job["seed"], thinking=False, use_cot_caption=False,
                              use_cot_metas=False, use_cot_language=False, inference_steps=8)
    config = GenerationConfig(batch_size=1, audio_format="wav", use_random_seed=False, seeds=[job["seed"]])
    then = time.monotonic()
    result = generate_music(handler, None, params, config, save_dir=str(HERE / "output"))
    if not result.success or not result.audios:
        raise RuntimeError("inference")
    audio, rate = sf.read(result.audios[0]["path"], always_2d=True)
    frames = round(rate * job["seconds"])
    if len(audio) < frames - rate * .25 or not np.isfinite(audio).all() or np.std(audio)<.0001:
        raise RuntimeError("invalid audio")
    audio = audio[:frames]
    audio = np.pad(audio, ((0, frames-len(audio)), (0, 0)))
    fade = min(len(audio)//4, rate//5)
    audio[-fade:] *= np.linspace(1, 0, fade)[:, None]
    sf.write("score.wav", audio, rate, subtype="PCM_16")
    request = urllib.request.Request(job["put"], Path("score.wav").read_bytes(),
                                     {"If-None-Match": "*"}, method="PUT")
    with urllib.request.urlopen(request, timeout=70):
        pass
    elapsed=round(time.monotonic()-then,2)
    if not (cache/"ready").is_file():
        try:
            for file in target.rglob("*"):
                rel=file.relative_to(target)
                if file.is_file() and ".cache" not in rel.parts and "__pycache__" not in rel.parts:
                    (cache/rel).parent.mkdir(parents=True,exist_ok=True)
                    shutil.copyfile(file,cache/rel)
            (cache/"ready").write_text(REV)
        except OSError:
            pass
    Path("output/result.json").write_text(json.dumps({"complete":True,"renderSec":elapsed}))


if __name__ == "__main__":
    if sys.argv[1]=="render":
        render()
    else:
        try:
            setup()
        except Exception as exc:
            print("ACE_FAILED", type(exc).__name__, flush=True)
            sys.exit(1)
