"""ComfyUI nodes for one isolated Studio job. Paths and commands never come from the graph."""
import os
from pathlib import Path
import subprocess


class StudioSource:
    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"recipe": (["RIFE", "SeedVR2"],)}}

    RETURN_TYPES = ("STUDIO_SHOT",)
    FUNCTION = "load"
    CATEGORY = "DollarGIF"

    def load(self, recipe):
        path = Path(os.environ["STUDIO_JOB_DIR"]) / "trim.mp4"
        if not path.is_file() or recipe not in ("RIFE", "SeedVR2"):
            raise ValueError("Invalid shot")
        return ((recipe, path),)


class StudioFinish:
    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"shot": ("STUDIO_SHOT",)}}

    RETURN_TYPES = ("STUDIO_RESULT",)
    FUNCTION = "render"
    CATEGORY = "DollarGIF"

    def render(self, shot):
        recipe, source = shot
        output = source.with_name("enhanced.mp4")
        if recipe == "RIFE":
            cmd = ["/opt/studio-python", "/opt/finish/rife.py", source, output]
        elif recipe == "SeedVR2":
            cmd = ["/opt/studio-python", "/opt/seed/inference_cli.py", source, "--resolution", "1440",
                   "--max_resolution", "2560", "--batch_size", "33", "--model_dir", "/weights/seed",
                   "--dit_model", "seedvr2_ema_3b_fp16.safetensors", "--output", output]
        else:
            raise ValueError("Unknown recipe")
        subprocess.run(cmd, cwd="/opt/seed" if recipe == "SeedVR2" else "/opt/finish", check=True)
        return (output,)


class StudioOutput:
    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"video": ("STUDIO_RESULT",)}}

    RETURN_TYPES = ()
    FUNCTION = "save"
    CATEGORY = "DollarGIF"
    OUTPUT_NODE = True

    def save(self, video):
        if not video.is_file() or not video.stat().st_size:
            raise RuntimeError("No rendered frames")
        return {"ui": {"studio": [video.name]}, "result": ()}


NODE_CLASS_MAPPINGS = {"StudioSource": StudioSource, "StudioFinish": StudioFinish, "StudioOutput": StudioOutput}
