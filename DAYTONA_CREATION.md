# Studio creation rollout

The two server switches default to off. No change to Muse, checkout or DNS is required.
Use a private deployment first. Never put worker credentials in client variables.

## Readiness

Both routes require existing server settings ENABLE_STUDIO_SHOTS=true, DAYTONA_API_KEY,
DAYTONA_WEIGHT_VOLUME_ID, DATABASE_URL, FIREBASE_PROJECT_ID, FIREBASE_WEB_API_KEY, FIREBASE_APP_ID, FIREBASE_SERVICE_ACCOUNT_JSON,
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

## Studio account setup

1. Use a dedicated Neon database. Apply ledger.sql as its server role. Use the NEON connection prefix in Vercel. NEON_DATABASE_URL takes priority over DATABASE_URL. In an authorized preview run node scripts/studio-db.mjs to initialize and verify the schema. Use a separate branch for previews.
2. Register a web app in Firebase. Enable Google and Email/Password, and authorize the exact Studio hosts. Set FIREBASE_PROJECT_ID, FIREBASE_WEB_API_KEY and FIREBASE_APP_ID. FIREBASE_AUTH_DOMAIN is optional. Store the dedicated admin credential as a sensitive FIREBASE_SERVICE_ACCOUNT_JSON variable. Never send the service account to the client.
3. Use Vercel KV_REST_API_URL and KV_REST_API_TOKEN, or set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN together for burst limits. The Neon guard still checks every starter claim. Enable ENABLE_CREW_REFILL=true to restore a depleted free balance to 2 on a subsequent UTC day.
4. For Cloudflare R2, set STUDIO_ENDPOINT to the account S3 endpoint, AWS_REGION to auto and STUDIO_BUCKET to a private Studio bucket. Use bucket scoped AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY. Allow GET, HEAD and PUT with Content-Type and If-None-Match for approved origins.
5. ENABLE_BACKGROUND_RENDERS=true enables Next after() processing and the My renders history. The function duration limit still applies. This is not a persistent queue. A later history read reconciles unfinished rows older than 20 minutes against storage. Test failure and timeout cases in preview.
