# DollarGIF Studio release notes

Target only studio.dollargif.com. No storefront changes. Keep all switches off until the corresponding approval. Run npm ci, npm test, npm run check:worker and npm run build. Node 24 was used here.

## What the controls do

Select an imported beat. Retake replaces it, using its first frame and the requested duration. Extend inserts a continuation. Bridge inserts a shot conditioned on both sides of the cut. The worker returns synced audio with generated footage. The original file remains in the bin. Finish passes accept up to five seconds. Compare 3× also works with a locally supplied matching result. Drag the seam, move the loupe, play at half speed, then keep or restore. The monitor compares raw sources, before grading and captions. MP4 uses a WebCodecs transcode of the local recording. WebM remains available on browsers without AVC or AAC encoding.

Song to Video is a separate Studio mode. Dry-run builds the beat grid, storyboard and multi-GPU shard plan at $0. Live song renders stay behind `ENABLE_SONG_VIDEO` and the same spot, snapshot, 15-minute and cleanup rules. See SONG_VIDEO.md.

The older whole reel controls produce scripts and dry runs. Production refuses the legacy synthetic live job endpoint. Shot prices are separate from the old whole reel bands. The browser demo uses the local Pacific Drift practice reel. See public/reel/credits.txt for sources. To enable verified samples, set `NEXT_PUBLIC_BENCHMARK_ORIGIN=/benchmarks` before building. Media loads 720p.mp4 and 1080p.mp4 directly. Compare uses the reconstructed source.mp4 and originals/hearthcut_bench_60fps.mp4 (SeedVR2 plus RIFE). The standalone intermediates were never saved. See HANDOFF_ASSETS.md for provenance.

## Provision in staging

1. Set Supabase URL and anonymous key, configure the email template to show the OTP token, and apply ledger.sql with a server database role that can access the tables under RLS. Set DATABASE_URL with TLS. Sessions expire with the access token. Sign in again after expiry. Do not import developer balances. Use the studio only with verified identity in production.
2. Use a private, dedicated S3 compatible bucket. Set STUDIO_BUCKET, STUDIO_ENDPOINT, region and restricted credentials. Permit CORS GET, HEAD and PUT from the studio origin with Content-Type, If-None-Match and Range. Require conditional creates. Set retention and user quotas before public access. Uploads transfer complete selected source files. Signed download links last an hour. A storage lifecycle policy must expire media and checkpoints.
3. Audio and video references need the bucket and identity. Exclude x-meta-key from all request tracing. Personal keys stay in the active password input between requests. Video inputs must already be unrotated MP4 or MOV at 24 fps in a supported 720p size. Example conversion follows.

```sh
ffmpeg -i input.mov -vf "scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2,fps=24" -c:v libx264 -c:a aac normalized.mp4
```

4. Build the worker from the worker directory using docker build --target studio. Set HEARTHCUT_GPU_IMAGE to the immutable image reference. Set DAYTONA_WEIGHT_VOLUME_ID to a prefilled volume. Accept the gated license first. Mount the five files from the handoff at /weights with the listed subdirectories. SeedVR2 needs /weights/seed/seedvr2_ema_3b_fp16.safetensors and /weights/seed/ema_vae_fp16.safetensors. Install the registry RIFE 4.26 checkpoint as /weights/rife426.safetensors. Review the bundled ComfyUI module license before distributing an image. The optional flash target needs a matching block_sparse_attn wheel in the build context and /weights/FlashVSR-v1.1. Validate Blackwell support before setting ENABLE_FLASHVSR.
5. Allow long running requests with enough time for cleanup. ENABLE_STUDIO_PROGRESS enables optional Supabase Realtime broadcasts of stage names on random per request topics. They contain no job inputs or credentials. A single preemption retry reuses a completed model pass if both the cumulative estimate and time budget allow it. A disconnect or timeout after sandbox creation needs operator reconciliation. A failed launch before sandbox creation refunds automatically.
6. Keep ENABLE_STUDIO_SHOTS false pending shot rate approval. Test the real image, volume mount, cleanup, S3 PUT and timing in a separately authorized spot run. Only then enable the selected shot endpoints. Pricing for a five second shot is 2 or 3 credits for LTX, 1 for RIFE and 4 for SeedVR2. FlashVSR retains 6 credits. Free GPU shots are clean by default. FREE_WATERMARK_ENABLED=true adds the studio.dollargif.com corner mark only to free GPU results.
7. Keep ENABLE_STUDIO_CHECKOUT false until authorized. Use a dedicated Stripe endpoint and matching webhook secret. Confirm pack amounts and signed replay behavior in test mode first. No live products or prices need editing. Hosted Muse separately requires ENABLE_HOSTED_MUSE and OPENROUTER_API_KEY. Review the Batch pack margin before activation. Fractional billed seconds round up to whole credits. Reconcile ambiguous provider failures before retrying a paid request.

## Release checks

Validate provider credentials and any application logs in an isolated staging environment. Test real output quality, media retention, interrupted uploads, OTP expiry, rate limits, WebSocket access, Stripe test fulfillment and worker teardown. No DNS change, Vercel project change, live billing or paid run is part of the branch.

## Free Launch Crew

Apply the complete idempotent ledger.sql migration before rollout. A verified account receives 10 starter credits once on first wallet access, including accounts from before the offer. The starter balance is separate from purchased credits. Five 720p shots cost 10. Two 720p shots, two RIFE passes and one SeedVR2 pass also cost 10. Browser editing and exports and both Muse BYOK modes never spend studio credits. The selected provider bills the key owner.

The free GPU path requires a signed in person, PostgreSQL, and Vercel's platform supplied x-vercel-forwarded-for. Enable Vercel system environment variables. A missing address blocks the free path. Free claims allow five jobs per account and fifteen per hashed IP over ten rolling minutes. Refunded attempts count toward the rate limit. DAILY_FREE_CREDIT_CAP defaults to 100 across all accounts per UTC day. Zero pauses free claims. The cap meters starter credits, not dollars. A failed launch before sandbox creation returns the reservation. Paid credits require explicit selection and bypass free limits. Hosted Muse remains off.

Run the concurrency test using an empty disposable local PostgreSQL database with CREW_TEST_URL set and the command below.

```sh
node --import tsx --test integration/crew.test.ts
```

## Six Takes and personal keys

The first action opens a local 2 to 30 second video in Six Takes. A creator can transfer timing and original audio into the timeline. The first transfer replaces the demo. Later transfers append. Framing, captions, loop blends and zoom envelopes are local preview effects. The reaction GIF shortcut targets the timeline.

Only the Studio server handles Daytona credentials. No infrastructure key is needed for local edits or personal Muse requests. Under Generate a video or Create a keyframe, choose Meta developer or OpenRouter. Switching provider clears the key. Do not enable request header or body logging. Do not paste keys in chat.

A Meta developer key travels in x-meta-key to the same origin /api/meta route on each call. The route sends bearer authorization only to api.meta.ai, refuses redirects and never writes credentials to storage. Check key requests one video listing and discards the result. Image references on this path have a combined 3 MB input limit. Verify image and video permissions separately before release.

## OpenRouter and returning creators

The browser uses OpenRouter directly for Muse with a personal OpenRouter key. Use a dedicated key with a low spending limit. Check key calls GET /api/v1/key. Studio keeps the input in the current page only. Clearing the field, leaving the tool while idle, signing out or reloading removes it. A submitted request can still finish and incur charges. Prompts and image references go to OpenRouter. Audio and video use signed Studio storage links and require sign in. Configure bucket lifecycle rules to expire uploads. Use a trusted device and avoid untrusted browser extensions.

Hosted Muse requires explicit paid selection and a server only OPENROUTER_API_KEY. Keep ENABLE_HOSTED_MUSE=false until live validation and billing approval. Image requests use /api/v1/images and video jobs use /api/v1/videos. Check both models with a limited key in staging before rollout. Test permission failures, a single image, a four second video, extension billing, terminal refunds and recovery after a disconnected client. Reconcile uncertain submissions with OpenRouter activity before retrying. No automatic retries for generation.

ENABLE_CREW_REFILL=false by default. When enabled, on a later UTC day after starter use, wallet access replenishes balances under two to two once, enough for one standard 720p shot or two smooths. No accumulation for missed days. All free spend still requires the original account, IP and global daily checks. Paid balances remain separate.

## Private ComfyUI staging

Open Shot lab → ComfyUI workflows. Smooth uses RIFE 4.26 at 60 fps for 1 credit. Upscale uses SeedVR2 with a 1440p target and 2560 pixel long edge cap for 4 credits. The linked combined benchmark is precomputed. Neither recipe accepts arbitrary node JSON. The older whole reel planner and COMFY_URL are separate and do not enable these workflows.

1. Run `npm test` and `npm run check:worker` with FFmpeg and FFprobe installed. The transport test uses a local HTTP fixture and generated footage. It does not run models.
2. Build `docker build --target comfy -t studio-comfy worker` on a Docker host. The isolated ComfyUI process orchestrates the job on loopback. Its custom nodes run the original GPU adapters with the CUDA Python environment. Do not expose port 8188. Review licenses and scan the image before publishing.
3. On an approved GPU machine mount the prefilled /weights volume and a writable /media folder containing a test clip. Run `python /opt/studio/probe.py /media/input.mp4 /media/smooth.mp4 --recipe RIFE` and then repeat with `/media/upscale.mp4 --recipe SeedVR2`. Use fresh output names. These two second probes use the actual queue, models and FFmpeg. Check duration, frame rate, dimensions, audio and elapsed time. Confirm teardown. No worker image or GPU result is certified by the offline tests.
4. Only after successful probes configure the preview environment. Set STUDIO_COMFY_IMAGE to the immutable tested image, DAYTONA_API_KEY, DAYTONA_WEIGHT_VOLUME_ID, DATABASE_URL, SUPABASE_URL, SUPABASE_ANON_KEY, STUDIO_BUCKET, STUDIO_ENDPOINT, AWS_REGION, AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY for staging only. Apply ledger.sql. Set ENABLE_STUDIO_SHOTS=true and ENABLE_COMFY_SHOTS=true. Leave HEARTHCUT_GPU_IMAGE unset for ComfyUI only. ENABLE_STUDIO_PROGRESS=true enables stage broadcasts. Set HEARTHCUT_CREDIT_CAP_USD and DAILY_FREE_CREDIT_CAP conservatively. Leave checkout and hosted Muse disabled.
5. Test one signed in upload through /api/shot, inspect the finished MP4 and verify the job ledger and sandbox deletion. If a handled failure leaves no output, ComfyUI credits return once. A started sandbox still counts against the free usage fuse. Reconcile process terminations or lost callbacks manually. Turn ENABLE_COMFY_SHOTS off and redeploy to halt new workflow launches.

## Access and help

The public guide lives at /docs. Studio selects its own server OpenRouter account first. Enable paid hosted use only after approval with ENABLE_HOSTED_MUSE. Personal keys require explicit selection. They never supply an automatic fallback after a failed submission.

For internal preview access set STUDIO_OWNER_EMAIL to one email address. Only an exact match from a verified, nonanonymous Supabase session qualifies. ENABLE_TEAM_MUSE=true enables hosted requests for that account with the shared OPENROUTER_API_KEY, database and object storage configured. Studio never exposes the key or the allowed email through session responses. GPU shots require their own worker configuration. Owner calls use no wallet credits. Provider charges still apply.

STUDIO_OWNER_DAILY_UNITS defaults to 100 quoted units per UTC day across Muse and shots. Use 0 to stop new owner jobs. Reservations count even for interrupted requests. This is a usage limit, not a guaranteed dollar limit. Keep a provider spending cap. Disable ENABLE_TEAM_MUSE for the private path, disable ENABLE_HOSTED_MUSE to stop paid requests, and clear STUDIO_OWNER_EMAIL to revoke the owner exemption. Redeploy after configuration changes.
