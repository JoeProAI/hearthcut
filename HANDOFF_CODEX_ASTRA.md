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
