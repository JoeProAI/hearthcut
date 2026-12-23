import re
import sys

import cv2
import torch
from safetensors.torch import load_file
from ifnet import IFNet, detect_rife_config


@torch.inference_mode()
def interpolate(src, dst):
    weights = {}
    for name, value in load_file("/weights/rife426.safetensors").items():
        name = name.removeprefix("module.").removeprefix("flownet.")
        if not name.startswith(("teacher.", "caltime.")):
            weights[re.sub(r"^block(\d+)\.", r"blocks.\1.", name)] = value
    model = IFNet(*detect_rife_config(weights))
    model.load_state_dict(weights)
    model = model.eval().cuda().half()
    stream = cv2.VideoCapture(src)
    ok, frame = stream.read()
    if not ok:
        raise ValueError("Missing frames")
    h, w = frame.shape[:2]
    writer = cv2.VideoWriter(dst, cv2.VideoWriter_fourcc(*"mp4v"), 60, (w, h))

    def tensor(image):
        rgb = torch.from_numpy(cv2.cvtColor(image, cv2.COLOR_BGR2RGB)).cuda().half()
        return torch.nn.functional.pad(rgb.permute(2, 0, 1)[None] / 255, (0, -w % 64, 0, -h % 64))

    left = tensor(frame)
    while True:
        writer.write(frame)
        ok, new = stream.read()
        if not ok:
            writer.write(frame)
            break
        right = tensor(new)
        mid = model(left, right)[0, :, :h, :w].permute(1, 2, 0).clamp(0, 1)
        writer.write(cv2.cvtColor((mid * 255).byte().cpu().numpy(), cv2.COLOR_RGB2BGR))
        left, frame = right, new
    writer.release()
    stream.release()


interpolate(*sys.argv[1:])
