FROM pytorch/pytorch:2.7.0-cuda12.8-cudnn9-runtime AS studio
RUN apt-get update && apt-get install -y gcc libc6-dev git ffmpeg fonts-dejavu-core libgl1 && rm -rf /var/lib/apt/lists/*
RUN pip install uv
WORKDIR /opt/ltx
RUN git init && git fetch --depth 1 https://github.com/Lightricks/LTX-2.git c3a7efb18256cba2d76cc32f5b47811d7c9ad642 && git checkout FETCH_HEAD \
    && python3 -c 'import re; from pathlib import Path; \
p = Path("packages/ltx-core/pyproject.toml"); \
s = re.sub(r"(?ms)^natten = \[.*?^\]\n|^natten = \{[^\n]*\}\n", "", p.read_text()); \
p.write_text(re.sub(r"(?m)^\[\[tool\.uv\.index\]\]\nname = \"natten\"\n[^[]*", "", s))' \
    && uv lock && uv sync --frozen --no-dev --package ltx-pipelines
WORKDIR /opt/seed
RUN git init && git fetch --depth 1 https://github.com/numz/ComfyUI-SeedVR2_VideoUpscaler.git f7362118d67db1045f4374428a0f5c814c7d0b7a && git checkout FETCH_HEAD && pip install -r requirements.txt
WORKDIR /root
WORKDIR /opt/finish
RUN git init && git fetch --depth 1 https://github.com/Comfy-Org/ComfyUI.git f87f531462dd4dab331ee3ae66eeae4e21b73cd1 && git show FETCH_HEAD:comfy_extras/frame_interpolation_models/ifnet.py | sed 's/^import comfy.ops$/# standalone/;s/^ops = comfy.ops.disable_weight_init$/ops = nn/' > ifnet.py && git show FETCH_HEAD:LICENSE > ComfyUI-LICENSE && test -s ifnet.py
COPY rife.py flash.py ./
WORKDIR /root

FROM studio AS flash
# Supply a vetted CUDA/Torch 2.7 build for this architecture.
COPY block_sparse_attn*.whl /tmp/
WORKDIR /opt/flash
RUN git init && git fetch --depth 1 https://github.com/OpenImagingLab/FlashVSR.git 0d403ee351905cb1d5eb802855cc4c1f0f4cf929 && git checkout FETCH_HEAD && python -m venv --system-site-packages .venv && grep -vE '^(torch|torchaudio|torchvision)==' requirements.txt >/tmp/flash.txt && .venv/bin/pip install -r /tmp/flash.txt /tmp/block_sparse_attn*.whl && .venv/bin/pip install --no-deps -e . && ln -s /weights/FlashVSR-v1.1 examples/WanVSR/FlashVSR-v1.1
WORKDIR /root
# ComfyUI orchestrates the graph. Model subprocesses use the original CUDA environment.
FROM studio AS comfy
WORKDIR /opt/comfy
RUN git init && git fetch --depth 1 https://github.com/Comfy-Org/ComfyUI.git f87f531462dd4dab331ee3ae66eeae4e21b73cd1 && git checkout FETCH_HEAD
RUN python -m venv --system-site-packages .venv && grep -vE '^(torch|torchaudio|torchvision)([[:space:]<>=!~]|$)' requirements.txt >/tmp/comfy.txt && .venv/bin/pip install -r /tmp/comfy.txt
COPY studio_nodes.py custom_nodes/studio_nodes.py
COPY shot.py probe.py /opt/studio/
RUN ln -s "$(command -v python)" /opt/studio-python && .venv/bin/python main.py --help >/dev/null
WORKDIR /root
FROM studio AS default
