# HearthCut

See [Studio release notes](STUDIO.md) for the current editor, deployment gates, authentication, storage and worker setup. The original whole reel live mode below is development only.

Browser edit bay for picture, sound, and spot-GPU automation. The timeline plays in the page. The same cut list can dry-run a Daytona sandbox plan at $0, or launch a spot GPU when `DAYTONA_API_KEY` is set.

## What runs where

- The page is a Next.js App Router client: canvas preview, WebAudio, trim, split, reorder, grade, captions, and a MediaRecorder WebM export.
- **Load Demo Sequence** paints three procedural clips and a kick bed in the browser. No upload is required to play, scrub, or export.
- `GET /api/models` and `GET /api/templates` serve the open-weight registry and the five automation templates.
- `POST /api/jobs` with `{ "mode": "dry-run" }` returns the FFmpeg shell script, the ComfyUI workflow JSON, the Daytona sandbox spec, and the spot credit estimate. Nothing is launched.
- `POST /api/jobs` with `{ "mode": "live" }` launches only when the estimate is inside the credit cap and the 15-minute auto-stop, and a key is configured.
- Live sandboxes run `worker/comfy_ffmpeg_worker.py`. The worker accepts only `ffmpeg` argv, optionally posts the workflow to `COMFY_URL`, and writes `output/result.json`. Browser bytes are not uploaded. Live mode renders lavfi stand-ins from the same graph builder so the sandbox can finish without the user's files. The downloaded shell script names the real timeline files.

## Local development

```bash
npm install
npm test
npm run check:worker
npm run dev
```

Open `http://localhost:3000`.

`npm run build` produces the production bundle. `npm start` serves it.

## Daytona guardrails

`lib/daytona-runner.ts` is the only place that creates a sandbox.

- Create uses `daytona.v0.create` with `spot: true` and a public image string. The request never includes a `snapshot` field. Image builds that Daytona materializes internally are not a snapshot create.
- The returned sandbox is refreshed and must report `spot === true`. Anything else is deleted immediately and the job fails.
- `autoStopInterval` is set to 15 minutes and checked again. A sandbox that will not stop at 15 minutes is deleted.
- `ttlMinutes` is 15 and `autoDeleteInterval` is 0.
- `delete()` runs in a `finally` block on success and on failure.
- The default credit cap is **$5.00**. `HEARTHCUT_CREDIT_CAP_USD` can only lower it. A launch whose estimate exceeds the cap or the 15-minute window is rejected before `create`.
- A live launch on the published app requires the signed-in viewer. Dry-run stays available without spending. Locally, the dev server simulates a viewer so the bay can be exercised without a login.
- Spot requires a GPU, so FFmpeg-only jobs still request RTX PRO 6000.

Spot rates in `lib/models.ts` are the December 18, 2026 Daytona ranges, used by the meter. They are not an invoice. The credit cap uses the high end of each range.

| Box | Spot | Role |
| --- | --- | --- |
| RTX PRO 6000 96 GB | $1.95–$3.41/hr | Default. CPU and RAM add about $0.40–$1.40/hr. |
| H200 141 GB | $2.87/hr | Headroom only. This stack does not require it. |
| B300 | $5.17/hr | Not selected. Launching one needs an explicit yes. |

## Commercial model stack

HearthCut is a general Daytona GPU video editor. It can run LTX-2.5 under the LTX-2.x Community License. That license is free, including commercial use, while annual revenue with affiliates stays under $10M. It is not a license to ship a product that competes with or replaces Lightricks. The weights are gated: someone has to accept the license on each Hugging Face card before a sandbox can download them.

The model picker and the ComfyUI workflow both read `lib/models.ts`. Defaults:

| Role | Default | Hugging Face | License |
| --- | --- | --- | --- |
| Generator | LTX-2.5 | `Lightricks/LTX-2.5` | LTX-2.x Community, gated. 22B synced video and audio, native multishot, Retake. 32 GB minimum, 4K peak about 72.8–94.7 GB. |
| Generator alternate | Wan 2.2 A14B / TI2V-5B | `Wan-AI/Wan2.2-T2V-A14B`, `Wan-AI/Wan2.2-TI2V-5B` | Apache 2.0. A14B peaked about 81 GB. |
| VFX | Bernini-R | `ByteDance/Bernini-R` | Apache 2.0. |
| VFX alternate | Wan 2.2 VACE-Fun, Wan 2.1 VACE | `alibaba-pai/Wan2.2-VACE-Fun-A14B`, `Wan-AI/Wan2.1-VACE-14B` | Apache 2.0. |
| IC-LoRA | Clean Plate, Alpha Gen, Ingredients, Day-to-Night, Colorization, Deblur, Restore, 2x upscaler | `Lightricks/LTX-2.5-22b-IC-LoRA-*` | Same gated LTX-2.x Community license. Off until selected. |
| Interpolate | RIFE 4.26, or FILM | `Comfy-Org/Frame-Interpolation` | MIT. |
| Upscale | SeedVR2 7B | `ByteDance-Seed/SeedVR2-7B` | Apache 2.0. Speed variant is the `Comfy-Org/SeedVR2` 3B repack. |
| Upscale alternate | FlashVSR v1.1 | `JunhaoZhuang/FlashVSR-v1.1` | Apache 2.0. |
| Matte | BiRefNet, or SAM 2.1 | `ZhengPeng7/BiRefNet`, `facebook/sam2.1-hiera-large` | MIT, Apache 2.0. |
| Foley | HunyuanVideo-Foley | `tencent/HunyuanVideo-Foley` | Tencent Hunyuan Community. US is allowed. EU, UK, and South Korea are not. |

Every default in that table fits one RTX PRO 6000. The meter plans 4K LTX-2.5 on the slower published wall time (about 13.6–25.8 minutes for 10 seconds of best-quality 4K, including model load), so a full generate-and-finish pass can trip the 15-minute auto-stop before it spends the cap. Cold start to ready is about 3 minutes 10 seconds when the box is cold.

MMAudio, MatAnyone, GIMM-VFI, and MiniMax H3 are not in this stack.

## Credits

Free Crew keeps the browser timeline, preview, 1080 WebM export, and FFmpeg/Comfy/Daytona script export unlimited. Each workspace also gets 3 cloud starter jobs for FFmpeg and audio, RIFE 4.26, SeedVR2 3B or FlashVSR, and BiRefNet. Those renders carry a corner `HEARTHCUT` mark.

Paid packs are one-time: Starter $9 / 50 credits, Studio $29 / 200 credits, Batch $99 / 800 credits. A job spends 2, 6, or 12 credits. Dry-run stays $0. With `STRIPE_SECRET_KEY` unset, checkout is a local test confirmation and the webhook route stays dark. With the key and `STRIPE_WEBHOOK_SECRET` set, Checkout is a real `mode=payment` session that charges the catalog price (`STRIPE_PRICE_STARTER`, `STRIPE_PRICE_STUDIO`, `STRIPE_PRICE_BATCH`, or the defaults in `lib/billing.ts`). Credits land from the signed webhook, once per session id. The ledger is `data/billing.json`, written by rename so a refresh cannot double-credit.

Reaction GIF / Loop export is free on every tier, including Free Crew. It grabs a 1–6 second slice from the playhead, burns optional top and bottom lines, and downloads a looping GIF from the browser. The same panel prints an FFmpeg `palettegen` / `paletteuse` command. The DollarGIF link goes to [dollargif.com](https://dollargif.com), Joseph's film-lab storefront for custom 6 second darkroom GIFs.

## Environment

Copy `.env.example`. All of these are server-only.

| Name | Role |
| --- | --- |
| `DAYTONA_API_KEY` | Enables live spot execution. Absent means dry-run only. |
| `DAYTONA_V0_API_URL` | Optional v0 API base. Blank uses `https://app.daytona.io/api`. |
| `HEARTHCUT_CREDIT_CAP_USD` | Cap at or below 5.00. |
| `HEARTHCUT_GPU_IMAGE` | Image reference. Default `pytorch/pytorch:2.11.0-cuda12.8-cudnn9-runtime`. |
| `COMFY_URL` | Optional ComfyUI inside the sandbox, for example `http://127.0.0.1:8188`. |
| `STRIPE_SECRET_KEY` | Live Checkout. Prefer a restricted `rk_` key. Blank keeps the simulated test checkout. |
| `STRIPE_WEBHOOK_SECRET` | Verifies `Stripe-Signature` before a pack is granted. |
| `STRIPE_PRICE_STARTER` | Optional override for the $9 Starter price id. |
| `STRIPE_PRICE_STUDIO` | Optional override for the $29 Studio price id. |
| `STRIPE_PRICE_BATCH` | Optional override for the $99 Batch price id. |

Do not commit a real key. The browser only learns whether a key is present.

## Keyboard

`Space` plays and pauses. `S` splits the selected picture at the playhead. `Delete` or `Backspace` lifts the selection. `J` and `L` shuttle, `K` holds. Shortcuts ignore focused fields.
