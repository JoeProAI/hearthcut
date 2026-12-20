# Studio creation rollout

The two server switches default to off. No change to Muse, checkout or DNS is required.
Use a private deployment first. Never put worker credentials in client variables.

## Readiness

Both routes require existing server settings ENABLE_STUDIO_SHOTS=true, DAYTONA_API_KEY,
DAYTONA_WEIGHT_VOLUME_ID, DATABASE_URL, SUPABASE_URL, SUPABASE_ANON_KEY,
STUDIO_BUCKET, AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY. Keep existing AWS_REGION and
STUDIO_ENDPOINT where applicable. Private object storage must allow browser GET and PUT
with If-None-Match from the preview origin. Use the existing wallet and free claim migrations.
Set DAILY_FREE_CREDIT_CAP=100 and FREE_WATERMARK_ENABLED=false for early access.

* ENABLE_DAYTONA_VIDEO=false controls text and first frame video independently of image creation.
  HEARTHCUT_GPU_IMAGE needs the existing LTX 2.5 distilled runtime, FFmpeg and the five
  safetensors files listed in worker/shot.py under /weights. Output is 5 seconds at 24 fps,
  normalized from 1280 × 704 to 1280 × 720. First frame accepts JPG, PNG or WebP up to 10 MB.
* ENABLE_DAYTONA_IMAGE=false controls square image generation. STUDIO_COMFY_IMAGE must
  support CUDA in /opt/comfy/.venv, standard ComfyUI nodes and FFmpeg. Provision an
  authorized SDXL base checkpoint at /weights/checkpoints/sd_xl_base_1.0.safetensors.
  This worker launches ComfyUI on loopback. ENABLE_COMFY_SHOTS controls separate finish tools.
* STUDIO_OWNER_EMAIL is checked against a verified account. STUDIO_OWNER_DAILY_UNITS limits
  owner usage. Owner jobs consume compute even with zero wallet debit.

## Before enabling customer access

Run npm test, python3 worker/test_generation.py and python3 worker/test_comfy.py.
After compute approval, test one signed in owner job for each path. Confirm a valid PNG,
a playable MP4 from text, and an MP4 conditioned on a test image. Verify cleanup of each
spot sandbox. Measure actual cold and warm duration, total cost and queue time before
approving the provisional 2 credit video and 1 credit image prices. Test starter, paid,
rate limit, daily fuse and failure refund paths on a staging wallet. Do not enable production
until validated. To stop new jobs, turn both creation flags off and redeploy.
