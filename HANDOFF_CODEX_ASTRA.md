# HearthCut handoff for Codex Astra 6.3

HearthCut is a browser edit bay plus a Daytona spot-GPU workbench. The timeline, grade, captions, and preview run in the browser. Cloud jobs are ComfyUI and FFmpeg plans that launch only on a spot sandbox, then delete it. Frame this as a general Daytona GPU video editor. The default generator is LTX-2.5 under the LTX-2.x Community License (free under $10M revenue). Do not pitch the app as an LTX replacement.

## Architecture

| Path | Role |
| --- | --- |
| `app/page.tsx`, `components/editor/` | Edit bay. `use-editor.ts` owns transport, preview paint, WebM export, and the reaction GIF. |
| `components/editor/ExportPanel.tsx` | WebM and Reaction GIF tabs. Free for every tier. |
| `engine/` | Canvas paint, demo recipes, and `engine/gif.ts` (gifenc, looping GIF89a). |
| `lib/timeline.ts`, `lib/plan.ts`, `lib/estimate.ts` | Clip math, FFmpeg script, ComfyUI prompt, spot cost. |
| `lib/models.ts` | The only model registry. UI, plans, and `/api/models` read this. |
| `lib/billing.ts`, `lib/billing-store.ts` | Packs, quotes, entitlements, JSON ledger at `data/billing.json`. |
| `lib/stripe-signature.ts` | Webhook HMAC. |
| `lib/daytona-runner.ts` | Spot launch and teardown. |
| `lib/workspace.ts`, `cursor/identity.ts` | Workspace id is the signed-in subject. Locally that is the simulated `user:dev`. Do not edit `cursor/identity.ts`. |
| `app/api/jobs/route.ts` | Dry-run is free and does not need a key. Live checks the cap, identity, key, entitlements, then spends a starter job or credits. |
| `app/api/checkout/route.ts`, `app/api/credits/route.ts`, `app/api/webhooks/stripe/route.ts` | Checkout, balance, signed grant. |
| `worker/comfy_ffmpeg_worker.py` | Runs inside the sandbox. |
| `tests/` | `npm test` is `tsx --test tests/*.test.ts`. |

## Commands

```sh
npm test
npm run build
npm run check:worker
npm run dev
```

`npm test` and `npm run build` are the gate. Both must finish with zero errors. `check:worker` is `python3 -m py_compile` on the sandbox worker.

## Daytona spot invariants

These live in `lib/daytona-runner.ts`. A launch that drifts is refused.

- `spot=true` on create. After refresh, if `spot !== true`, delete immediately and throw.
- Create from an image. No `snapshot` field. `assertNoSnapshot` throws if one appears.
- `autoStopInterval: 15`, `ttlMinutes: 15`, `autoDeleteInterval: 0`, `ephemeral: true`.
- `enforceAutoStop(15)` must stick. If the observed auto-stop is not 15 minutes, delete and throw.
- `runSpotJob` deletes the sandbox in a `finally` block, including on worker failure.
- Hard cap is $5. `HEARTHCUT_CREDIT_CAP_USD` may only lower it. Estimates that exceed the cap or the 15-minute stop do not launch.
- API base is `DAYTONA_V0_API_URL` (default `https://app.daytona.io/api`). Do not switch the client to `DAYTONA_API_URL`. The SDK call is `daytona.v0.create`.
- GPU choice is the peak model VRAM, not the sum. RTX PRO 6000 covers the commercial stack. Do not auto-select B300. B300 needs Joe's explicit yes.
- The cost used for the cap is the high hourly rate divided by 3600.

## Model registry

Add or change a model only in `lib/models.ts`, with the verified Hugging Face id, license, and VRAM from the December 2026 audit. `assertKnownPicks` rejects anything else.

In the stack: Lightricks/LTX-2.5 (gated), Wan 2.2 A14B and TI2V-5B, Bernini-R, Wan 2.2 VACE-Fun, Wan 2.1 VACE, the LTX-2.5 IC-LoRAs, RIFE 4.26 and FILM, SeedVR2 7B and the Comfy-Org 3B, FlashVSR, BiRefNet, SAM 2.1, HunyuanVideo-Foley.

Out of the stack: MMAudio, MatAnyone, GIMM-VFI, MiniMax H3. Do not invent HF ids. LTX downloads need the user to accept the HF license. HunyuanVideo-Foley is allowed in the US and not in the EU, UK, or South Korea.

## Stripe

One-time Checkout only. No `payment_method_types`. No `automatic_tax`. API version `2026-11-18.endive`. Prefer a restricted `rk_` key over a full `sk_` key. Never commit a key.

| Env | Role |
| --- | --- |
| `STRIPE_SECRET_KEY` | When unset, `POST /api/checkout` opens a simulated session and `confirm: true` grants the pack locally. When set, confirm is refused (409) and Checkout is live. |
| `STRIPE_WEBHOOK_SECRET` | HMAC `t=,v1=` with a 300 second tolerance. |
| `STRIPE_PRICE_STARTER` | Override. Default `price_1Uo666G21OXgrh3fLzGoeZNC` ($9 / 50). |
| `STRIPE_PRICE_STUDIO` | Override. Default `price_1Uo668G21OXgrh3fRIokm8I0` ($29 / 200). |
| `STRIPE_PRICE_BATCH` | Override. Default `price_1Uo66AG21OXgrh3fQUmKf30h` ($99 / 800). |

Live line items are `line_items[0][price]` plus quantity 1. Do not also send `price_data`. Session metadata still carries `packId` and `workspaceId`. Grant only from `checkout.session.completed` and `checkout.session.async_payment_succeeded`, and only when `payment_status` is not `unpaid`. Grants are idempotent on the session id. The success URL must keep `{CHECKOUT_SESSION_ID}` unescaped.

Free Crew: unlimited browser edit, preview, 1080 WebM, scripts, and reaction GIFs, plus 3 watermarked cloud starter jobs for the fast passes in `quoteJob`. Generation, VFX, and 4K are paid. The corner mark is `HEARTHCUT` and it is applied only on a settled free starter job.

## Reaction GIF and DollarGIF

`ExportPanel` takes a 1–6 second slice from the playhead (it slides back if the tail is shorter), optional top and bottom lines, and a browser GIF at 12 fps with a 480px long edge. `lib/gif-script.ts` prints the matching FFmpeg command: `palettegen=stats_mode=diff` then `paletteuse`. DollarGIF is Joseph's film-lab storefront at `https://dollargif.com`. Describe it as a darkroom. Do not call it AI.

## Polish for Astra, in order

1. Real user auth and a persistent Postgres or Supabase ledger. Replace `data/billing.json` and the simulated `user:dev` wallet. Keep idempotent grants and the refund if a live launch dies before a sandbox id exists.
2. Direct upload of timeline media to R2 or S3, then pass those URLs into the sandbox. Live jobs currently assume the inputs are already named `inputs/v001.mp4` inside the worker.
3. WebCodecs MP4 export. The browser export today is MediaRecorder WebM.
4. Live WebSocket progress from the spot worker. The client currently posts `/api/jobs` and reads the finished record.

## Verified Daytona RTX PRO 6000 Spot Benchmarks (Pass 1 + Pass 2, Dec 18, 2026)

Both passes ran on one NVIDIA RTX PRO 6000 Blackwell Server Edition (97,887 MiB VRAM, driver 595.91.07) from `pytorch/pytorch:2.7.0-cuda12.8-cudnn9-runtime`, `spot=True` verified on creation, 15-min auto-stop, no snapshot. Every sandbox was deleted, and 0 GPU sandboxes were left running.

### Pass 1: finish passes on the Grinch 5.00 s source (720x1280, 30 fps)

Clean run `54407439-ad47-4b7e-8e7a-5fceb8e14e50`: 10.77 min, $0.46 at $2.5507/hr all-in. Whole Pass 1 session: $0.68.

| Pass | Model / tool | Workload | Warm inference | Peak VRAM (`nvidia-smi`) | Warm-box cost (5 s clip) |
| --- | --- | --- | --- | --- | --- |
| Reframe | FFmpeg `h264_nvenc` | X Square 1080x1080 blurred sides, loudnorm, grade | 1.48 s | 651 MiB | $0.0010 |
| 60 fps | RIFE 4.26 (MIT) | 720x1280, 30 -> 60 fps (150 -> 300 frames) | 6.52 s (46.0 fps) | 2,292 MiB | $0.0046 |
| 2x upscale | SeedVR2 3B fp16 (Apache 2.0) | 720x1280 -> 1440x2560, `batch_size=33` | 436.47 s (7.27 min, 0.34 fps) | 84,772 MiB (84.8 GiB) | $0.3092 |
| 60 fps on 2K | RIFE 4.26 (MIT) | 1440x2560, 30 -> 60 fps | 13.59 s (22.1 fps) | 5,049 MiB | $0.0096 |

Spot preemption happened once (sandbox `e47df1b9`, 1.80 min, $0.0765). Treat spot runs as retryable and checkpoint stage outputs to object storage.

### Pass 2: Lightricks/LTX-2.5 Distilled bf16

Clean run `6c9bd4ee-3281-4083-b151-44315973388f`: 6.64 min, $0.33 ($0.3263) at $2.9481/hr all-in. Whole Pass 2 session incl. 2 setup fixes: $0.88. Pass 1 + Pass 2 combined: $1.57 against the $3.80 approved cap.

Pipeline: official `ltx_pipelines.distilled.DistilledPipeline`, `offload=none`, native `AUTO_TILING`, `natten` VAE decoder, `uv sync --frozen --extra natten`.

| Stage / Clip | Spec | Wall time | Peak VRAM (`nvidia-smi`) | Warm-box cost |
| --- | --- | --- | --- | --- |
| Cold start | Cached base image to shell ready | 1.89 s (75.99 s uncached) | - | amortized |
| Env setup | `apt` (ffmpeg, git, gcc) + `uv sync --frozen --extra natten` | 53.18 s | - | amortized |
| Weight pull | 66.2 GiB from HF, 4 threads | 208.63 s (3.48 min) | - | ~$0.17 |
| Clip 1, 720p | 1280x704, 121 frames (5.04 s @ 24 fps), synced 48 kHz stereo audio | 43.15 s (incl. first VRAM load + Triton JIT) | 40,949 MiB (40.0 GiB) | $0.0353 (~3.5c) |
| Clip 2, 1080p warm | 1920x1088, 121 frames (5.04 s @ 24 fps), synced 48 kHz stereo audio | 64.03 s | 44,525 MiB (43.5 GiB) | $0.0524 (~5.2c) |

What the numbers say:

- Full bf16 LTX-2.5 with `offload=none` leaves more than 50 GiB of VRAM headroom on a single RTX PRO 6000 (96 GB). No CPU offload and no quantization are needed.
- A 5 s synced audio-video clip costs 3.5c (720p) to 5.2c (1080p) on a warm box. That is 6x to 10x cheaper than the pre-benchmark estimate range ($0.26 to $2.84).
- The 3.48 min weight pull is the main overhead. Cache the weights (see the worker architecture below).
- SeedVR2 2x at 1440x2560 is the slow, costly pass at 7.27 min and $0.31. The Pass 1 report estimates an fp8 build (`seedvr2_ema_3b_fp8_e4m3fn.safetensors`) or a 1080p target would cut time and cost roughly in half. That fp8 option has not been benchmarked yet.

## Breaking Out of the Cookie-Cutter Editor Mold (Priority Redesign Brief for Codex Astra 6.3)

Joe's feedback, Dec 18, 2026: he likes the foundation, but the edit bay currently feels like a cookie-cutter NLE editor. It needs to become a standout, marketable AI-native product. He also said the SeedVR2 upscale difference is hard to notice in the Grinch clip, so the compare view has to show it up close.

Fix this bug first:

- **GPU meter overlap.** At a 1440x900 viewport, the sticky GPU meter overlaps the Export panel until the meter is toggled off. The Export panel must stay fully usable at 1440x900 with the meter on.

Then build these, in this order:

1. **In-place generative canvas tools.** Select any timeline beat, then run one of:
   - **Retake:** regenerate a bad 2 to 5 s beat with synced audio using LTX-2.5.
   - **Extend Shot:** image-to-video continuation from the last frame of the selected clip.
   - **Bridge Cut:** generate the transition between clip A and clip B.
   Each action shows its credit quote and estimated warm-box cost before launch, and drops the result back into the same beat on the timeline.
2. **Live 3x zoom-loupe compare viewport.** Inside the preview canvas, an interactive split-wipe plus a 3x detail loupe for SeedVR2 2x, FlashVSR, and RIFE 60 fps jobs, so users see the upgrade quality right away. Keep before and after frame-locked on the same playhead. For RIFE 60 fps, add a slow-motion toggle so the extra frames are visible.
3. **Tactile film-finishing UX.**
   - A magnetic story strip plus radial or contextual shot actions, instead of a generic NLE drawer grid.
   - Instant X Square (1:1), 9:16, and 16:9 safe-zone overlays on the preview.
   - Reaction GIF polish, with `dollargif.com` described as a darkroom. Do not call DollarGIF AI.
4. **Proof on the page.** Use the verified benchmark clips (LTX-2.5 720p and 1080p with synced audio, the SeedVR2 and RIFE 60 fps before/after) as the demo media, with the real timings and costs above.

Keep everything under "Daytona spot invariants", "Model registry", and "Stripe" while redesigning. `npm test` and `npm run build` stay the gate.

## Production Daytona Worker & Billing Architecture

### Worker image and weights

- **Persistent volume for weights.** Mount a Daytona volume holding the 66.2 GiB `Lightricks/LTX-2.5` bf16 files, so a job skips the 3.48 min cold download (~$0.17) and per-clip latency stays near 43 s (720p) or 64 s (1080p) on a warm process. Files:
  - `diffusion_models/ltx-2.5-22b-distilled-transformer-bf16.safetensors` (39.13 GiB)
  - `text_encoders/gemma4-12b-with-proj-ltx-2.5-bf16.safetensors` (24.46 GiB)
  - `vae/ltx-2.5-video-vae-bf16.safetensors` (1.37 GiB)
  - `vae/ltx-2.5-audio-vae-bf16.safetensors` (0.34 GiB)
  - `latent_upscale_models/ltx-2.5-latent-spatial-upscaler-x2-bf16-1.0.safetensors` (0.93 GiB)
  - The weights are gated. The HF license must be accepted before download.
- **Bake the toolchain into the image.** Put `gcc` and `libc6-dev` in the worker image so Triton JIT compiles on the runtime base, and preinstall `uv sync --frozen --extra natten` from the `Lightricks/LTX-2` repo. Building the image is fine. Launching sandboxes from a snapshot is not.

### Hard guardrails (already in `lib/daytona-runner.ts`, keep them)

- `spot=True` verified by refresh right after creation. If `spot !== true`, delete at once and throw.
- No snapshot-based GPU launches. Create from an image. `assertNoSnapshot` rejects any `snapshot` field.
- 15-min auto-stop, verified after `enforceAutoStop(15)`.
- Sandbox deletion in a `finally` block, including on worker failure.
- Per-job dollar cap. The hard cap is $5, and `HEARTHCUT_CREDIT_CAP_USD` may only lower it.
- Retry spot preemptions from the last checkpointed stage instead of restarting the whole job.

### Stripe credit-pack ledger

Replace the `data/billing.json` ledger with a persistent ledger (Postgres or Supabase) that records every webhook grant and every credit spend. Keep grants idempotent on the Checkout session id, and keep the refund when a live launch dies before a sandbox id exists. Live Product, Price, and Payment Link ids below are non-secret reference config on the JoeProAI live account. Never commit a Stripe API key, restricted key, or webhook secret.

| Pack | Price | Credits | Product ID | Price ID | Payment Link ID |
| --- | --- | --- | --- | --- | --- |
| Starter | $9 | 50 | `prod_VpldSXkyj1SGb7` | `price_1Uo666G21OXgrh3fLzGoeZNC` | `plink_1Uo66HG21OXgrh3fVql3Ef37` |
| Studio | $29 | 200 | `prod_Vpld0XahugB1b1` | `price_1Uo668G21OXgrh3fRIokm8I0` | `plink_1Uo66KG21OXgrh3fUfFV7cSy` |
| Batch | $99 | 800 | `prod_Vpld1QYE7Zu2HN` | `price_1Uo66AG21OXgrh3fQUmKf30h` | `plink_1Uo66PG21OXgrh3ftxncTLSd` |

### Credit pricing schedule

| Tier | Price | Credits |
| --- | --- | --- |
| Free Crew | $0 | Unlimited browser editing, plus 3 free GPU starter jobs with the corner `HEARTHCUT` mark |
| Starter pack | $9 | 50 |
| Studio pack | $29 | 200 |
| Batch pack | $99 | 800 |

| GPU job | Credit cost |
| --- | --- |
| LTX-2.5 720p, 5 s synced audio-video | 2 cr |
| LTX-2.5 1080p, 5 s synced audio-video | 3 cr |
| RIFE 60 fps | 1 cr |
| SeedVR2 2x | 4 cr |

Current code differs. `lib/billing.ts` prices by band: finish 2 cr, post (RIFE, upscale, matte) 6 cr, generate (LTX-2.5, Wan, Bernini) 12 cr. Moving to the per-job schedule above means changing `BANDS` in `lib/billing.ts` and the matching tests. Do not change live prices or packs without Joe's yes.

Warm-box margin check at Starter rate ($0.18 per credit): LTX-2.5 720p sells for $0.36 against $0.035 compute, 1080p $0.54 against $0.052, RIFE 60 fps $0.18 against $0.005, SeedVR2 2x $0.72 against $0.31. These exclude cold start, setup, and any weight pull on an uncached box.

## Domain & Unified Brand Architecture (`dollargif.com`)

Joe's decision, Dec 18, 2026: "Let's do it on dollargif.com see if we can uniform the two keeping the original as is."

### Where HearthCut lives

- **Zero new domain spend.** HearthCut lives on `studio.dollargif.com`. DNS for `dollargif.com` is on Cloudflare (nameservers `corey.ns.cloudflare.com`, `maya.ns.cloudflare.com`), and the apex and `www` resolve to `76.76.21.21` and are served by Vercel (`server: Vercel`). Both are already wired for `dollargif.com`.
- **Current state, checked Dec 18, 2026:** `studio.dollargif.com` has no DNS record yet (NXDOMAIN). Standing it up means adding one Cloudflare DNS record for `studio` and attaching the subdomain to the HearthCut Vercel project. Adding a domain to Vercel or changing DNS needs Joe's yes first. Do not buy a domain.
- **Keep the original `dollargif.com` completely intact.** Do not alter, break, redeploy, or overwrite the existing DollarGIF storefront at the apex or `www`. Do not add links to the DollarGIF site itself as part of this work. The only new DNS record allowed is `studio`.

### Live `dollargif.com` design tokens (read from the live HTML and CSS, Dec 18, 2026)

The live site is a small movie theater, not a lab bench. The header is a lit white marquee with a row of bulbs under it. The hero is a cinema screen framed by royal-blue velvet curtains, with a projector beam, dust motes, and seats. Pages are labeled as screens ("Screen 1 / Now running", an "ON AIR" split-flap board, "Screen 2", "Screen 3 / GIF library", "Screen 4 / GIF API for agents"). The hero copy reads "dollargif / two doors", "Make it free. Make it move."

| Token | Value | Use on the live site |
| --- | --- | --- |
| `--color-room` | `#03040a` | Page background, also `theme-color` |
| `--color-base` | `#080a16` | Base surface |
| `--color-tray` / `--color-tray-up` | `#0a0d22` / `#111633` | Raised surfaces |
| `--color-tile` | `#0a0c19` | Split-flap tile, marquee text |
| `--color-line` | `#2c3693` | Borders and rules |
| `--color-field` | `#6a76c4` | Nav button borders |
| `--color-paper` | `#dfe5fc` | Body text |
| `--color-muted` | `#aab5ea` | Secondary text |
| `--color-safe` / `--color-fixed` | `#9fe8ff` | Accent cyan (also the "$" in the favicon) |
| `--color-warn` | `#ff4f7a` | Warnings |
| `--color-velvet-0/1/2` | `#05083e` / `#1424b8` / `#3d4fff` | Curtain stripes, "gif" in the wordmark, favicon background |
| `--color-marquee` / edge | `#f3f6ff` / `#dde4f7` | White marquee header gradient |
| `--color-bulb` | `#bcd2ff` | Marquee bulbs |
| `--color-curtain-pink` / hi | `#ff3c5a` / `#ff788c` | Accent |
| `--color-curtain-cyan` / hi | `#3cdcc8` / `#8cffe6` | Accent |
| `color-scheme` | `dark` | |

Typography: display is **Big Shoulders** (weights 300 to 900, the wordmark is 900), body is **Instrument Sans** (400 to 700), and labels and nav are **IBM Plex Mono** (600, uppercase, `letter-spacing: .14em`). Anton is declared in the CSS but not used on the home page. Type scale: label 11px, meta 13px, body 15px, lede 17px, title card `clamp(40px, 5.6vw, 88px)`. Motion easing is `cubic-bezier(.2, .7, .1, 1)`.

Top-level structure:
- **Header marquee:** wordmark `dollar` + `gif` (left), "Screen 1 / Now running" ON AIR board (center), nav (right): Free maker (`/free`), Library (`/library`), Make one (`/#maker`), Your GIFs (`/mine`), Rules (`/terms`).
- **Home:** cinema hero with a Still / Run split-seam sample, then two doors (Screen 2 free maker, Screen 1 "Make one move", 5 for $5), the three-unit maker (Source, Describe the style, Print it), "Tonight / Double feature" still-versus-motion samples, "What comes back", and "Booth questions".
- **Footer:** Screen 1 / $1 lab, Screen 3 / GIF library, Screen 2 / Free maker, Your GIFs, House rules and refunds, Screen 4 / GIF API for agents, plus the SEO pages (video to GIF, add text, meme, words, photo). Sign-off line: "Six seconds. 480 wide. One palette per clip, encoded here."
- Title: "Free GIF Maker & Custom GIFs | dollargif". Packs: 5 for $5, 12 for $10, 30 for $20.

For contrast, HearthCut today uses a warm plum chassis (`--chassis #110e14`, `--deck #1b1621`, `--volt #c8ff2e`, `--rec #f03e2f`) with Bricolage Grotesque, Plus Jakarta Sans, and JetBrains Mono. That is the gap to close.

### Visual and nav unification

- Move HearthCut's darkroom / broadcast-bay styling onto the DollarGIF tokens above: `#03040a` room, royal-blue velvet and `#9fe8ff` cyan accents, Big Shoulders for display, Instrument Sans for body, IBM Plex Mono for labels and readouts. Keep the edit bay usable; do not copy the marquee header or curtains into the working canvas if they cost editing space.
- Add a clean top-bar link back to `https://dollargif.com` labeled **"DollarGIF Darkroom"**.
- Add a one-click **"Send clip to DollarGIF"** handoff from the Reaction GIF / Loop tab in `ExportPanel`, next to the existing darkroom link. Passing the clip across subdomains needs a defined handoff (download plus open, or a shared upload). Do not change DollarGIF's code to receive it without Joe's yes.
- Keep the 1440x900 GPU meter fix from the redesign brief in view while changing the top bar.

### Hard brand rule

Never market `dollargif.com` itself as "AI". Keep DollarGIF's film-lab / darkroom positioning pure. GPU compute, LTX-2.5, and SeedVR2 branding stay strictly on the `studio.dollargif.com` video-studio side. Observed fact for context: the live DollarGIF site already has a page at `/ai-gif-generator` titled "AI GIF Generator From a Text Prompt | dollargif". Leave it as is under the keep-original rule, and flag it to Joe rather than editing it.

## Meta Model API: Muse Video 2.0 & Muse Image 2.0 (BYOK + Hosted Pro Tier)

Approved by Joe, Dec 18, 2026. Muse is an optional second generator. It does not replace the default engine.

### Provider choice

Use Meta direct through the Meta Model API (`https://api.meta.ai/v1`, keys from `dev.meta.ai`), not OpenRouter.

- OpenRouter charges a 5.5% fee ($0.80 minimum) on card credit purchases (OpenRouter FAQ, checked Dec 18, 2026).
- Direct access gives the full `muse-video-2.0` parameter set: `reference_images`, `reference_videos`, `reference_audios`, `previous_video`, `ratio`, `duration`, `safety_identifier`.
- It leaves Joe's OpenRouter balance alone.

Video calls go over plain HTTP JSON. Meta's docs say the OpenAI SDK's `videos.create` sends multipart form data, which `POST /v1/videos` rejects. Image calls work with the OpenAI SDK pointed at `https://api.meta.ai/v1`.

### Verified specs and pricing (Meta docs, checked Dec 18, 2026)

Sources: `https://dev.meta.ai/docs/pricing-rate-limits`, `https://dev.meta.ai/docs/muse-video`, `https://dev.meta.ai/docs/muse-image`.

| Model | Spec | List price |
| --- | --- | --- |
| `muse-video-2.0` | One clip per request, 4 to 30 s (default 10), with synced audio. Ratios `16:9` (default), `9:16`, `4:3`, `3:4`, `1:1`, `21:9`. `resolution` is `720p`, the only value. Up to 20 `reference_images`, 5 `reference_videos`, 5 `reference_audios`. `previous_video` continues a clip from its last frame. Output MP4, H.264 24 fps, AAC audio. Renders usually take 1 to 4 minutes. Finished videos are deleted after 30 days, so copy them to HearthCut storage right away. | $0.08 per second of generated video, plus $0.08 per second of input video (`reference_videos` to edit, or `previous_video` to continue). Audio track and reference images included. |
| `muse-image-2.0` | Generate (`/v1/images/generations`) or edit and combine up to 10 input images (`/v1/images/edits`). 1 to 10 images per request. Any ratio from 1:4 to 4:1, 262,144 to 4,608,000 pixels (up to 2144x2144 square, about 2848x1600 at 16:9). Output webp, png, or jpeg as base64. | $0.01 per image returned |

Notes for Astra:

- **Input video rules.** Input clips must be MP4 or MOV, exactly one of the 720p output sizes, exactly 24 fps, with no rotation metadata. Each input clip is at least 4 s, and all input video in one request totals at most 30 s. Convert with FFmpeg before sending, for example `ffmpeg -i in.mov -vf "scale=1280:720,fps=24" out.mp4`.
- **"2K" for images.** Meta's docs do not use the label "2K". They give the pixel range above, which covers 2K-class sizes such as 2048x1152. Offer sizes inside that range.
- **Safety.** Meta blocks A-list celebrities, national politicians, and iconic studio characters, and always blocks sexual content involving minors and similar policy violations. A blocked render ends as `status: "failed"` with `content_policy_violation`. Show that error plainly. Send `safety_identifier` as a hash of the HearthCut workspace id, never a name or email.

### Two-phase rollout with zero cash risk

**Default engine stays Daytona RTX PRO 6000 with `Lightricks/LTX-2.5`.** Measured warm-box cost is $0.0353 per 5 s 720p clip and $0.0524 per 5 s 1080p clip, paid in prepaid Daytona credits, so $0 cash. At 2 credits (720p) and 3 credits (1080p), credit revenue margin against that compute runs about 85% to 90% across the packs. This is how Joe's roughly $16.4k Daytona credit bank turns into Stripe cash.

**Phase 1, ship on day 1: BYOK mode, $0 cash risk.**

- The user pastes their own `dev.meta.ai` API key.
- By default the key lives only in session memory in the browser and is sent per request in a header to the server route that calls Meta. Add a **Clear Key** button.
- Never log the key, never write it to the ledger, the job record, analytics, or error reports, and never store it in a plaintext database. If a later "remember my key" option is added, it needs encryption and Joe's yes.
- The user generates 720p multi-reference clips with `muse-video-2.0` or keyframes with `muse-image-2.0` on their own Meta bill.
- They then spend HearthCut Daytona credits on SeedVR2 1440p upscale, RIFE 60 fps, and export, including the Reaction GIF and the DollarGIF handoff.

**Phase 2, hosted Muse Pro tier, off by default.**

- Behind `ENABLE_HOSTED_MUSE=false`. Keep it false until Stripe cash funds a Meta API balance and Joe turns it on.
- `muse-video-2.0`: 1 credit per billed second, where billed seconds = `output_seconds + input_video_seconds`, mirroring Meta's two-sided meter.
- `muse-image-2.0`: 1 credit per 5 images, rounded up.

| Hosted Muse job | Meta cash cost | Credits | At Starter $0.18/cr | At Studio $0.145/cr | At Batch $0.12375/cr |
| --- | --- | --- | --- | --- | --- |
| 5 s clip, no input video | $0.40 | 5 | $0.90 (56% margin) | $0.725 (45% margin) | $0.619 (35% margin) |
| 5 s edit with a 5 s reference video | $0.80 | 10 | $1.80 (56%) | $1.45 (45%) | $1.24 (35%) |
| 5 images | $0.05 | 1 | $0.18 | $0.145 | $0.124 |

The 45% to 55% cash margin holds for Starter and Studio. The Batch pack is thinner at about 35%, so check it before turning the flag on.

### UI and safety details for Astra

- **Model selector** in the Generate / Retake panel:
  - `LTX-2.5 Daytona GPU [Default]`
  - `Muse Video 2.0 [20-Ref Consistency · BYOK / Pro]`
  - Keyframe option: `Muse Image 2.0 · 2K Multi-Ref`
  - Show the Pro label only when `ENABLE_HOSTED_MUSE` is true. Otherwise Muse options are BYOK only, and prompt for the key if none is set.
- **Pre-submit cost meter.** Before submit, show output seconds, input video seconds, and billed seconds (`output_seconds + input_video_seconds`) whenever a reference video or a clip to continue is attached. In BYOK mode show the Meta dollar estimate at $0.08 per billed second. In hosted mode show the credits. Image jobs show image count and the $0.01 per image estimate.
- **Keys and brand.** Never leak or log BYOK keys. Keep the `dollargif.com` apex untouched, and keep Muse branding on `studio.dollargif.com` only.

## Handoff readiness for Codex Astra 6.3

All items below are in this document:

- [x] Architecture, commands, Daytona spot invariants, model registry, Stripe rules, Reaction GIF and DollarGIF notes.
- [x] Verified Daytona RTX PRO 6000 spot benchmarks, Pass 1 (FFmpeg NVENC, RIFE 4.26, SeedVR2) and Pass 2 (LTX-2.5 720p and 1080p).
- [x] Redesign brief to move past the cookie-cutter editor, including the 1440x900 GPU meter overlap fix.
- [x] Production Daytona worker and billing architecture: weight volume, image toolchain, guardrails, Stripe ledger.
- [x] Stripe live pack Product, Price, and Payment Link IDs (non-secret reference config), plus the credit pricing schedule and the note that `lib/billing.ts` still prices by band.
- [x] DollarGIF cinema-style unification on `studio.dollargif.com`, with the apex kept as is.
- [x] Meta Model API Muse Video 2.0 and Muse Image 2.0 spec: BYOK on day 1, hosted Pro behind `ENABLE_HOSTED_MUSE=false`.

Open items that need Joe's yes before anyone acts: adding the `studio.dollargif.com` DNS record and Vercel domain, changing live prices or the credit bands, and turning on `ENABLE_HOSTED_MUSE`.
