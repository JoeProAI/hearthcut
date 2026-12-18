import os
import runpy
import sys
from pathlib import Path

source, dest = map(os.path.abspath, sys.argv[1:])
root = Path("/opt/flash/examples/WanVSR")
os.chdir(root)
sys.path.insert(0, str(root))
module = runpy.run_path("infer_flashvsr_v1.1_tiny.py")
pipe = module["init_pipeline"]()
frames, height, width, count, fps = module["prepare_input_tensor"](source, scale=2.0)
result = pipe(prompt="", negative_prompt="", cfg_scale=1, num_inference_steps=1, seed=0,
              LQ_video=frames, num_frames=count, height=height, width=width,
              is_full_block=False, if_buffer=True, topk_ratio=2*768*1280/(height*width),
              kv_ratio=3, local_range=11, color_fix=True)
module["save_video"](module["tensor2video"](result), dest, fps=fps, quality=8)
