# HearthCut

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

Costs in `lib/models.ts` are planning estimates for the meter, not a Daytona invoice. Hugging Face ids live on each model's `hfId`.

## Environment

Copy `.env.example`. All of these are server-only.

| Name | Role |
| --- | --- |
| `DAYTONA_API_KEY` | Enables live spot execution. Absent means dry-run only. |
| `DAYTONA_V0_API_URL` | Optional v0 API base. Blank uses `https://app.daytona.io/api`. |
| `HEARTHCUT_CREDIT_CAP_USD` | Cap at or below 5.00. |
| `HEARTHCUT_GPU_IMAGE` | Image reference. Default `pytorch/pytorch:2.11.0-cuda12.8-cudnn9-runtime`. |
| `COMFY_URL` | Optional ComfyUI inside the sandbox, for example `http://127.0.0.1:8188`. |

Do not commit a real key. The browser only learns whether a key is present.

## Keyboard

`Space` plays and pauses. `S` splits the selected picture at the playhead. `Delete` or `Backspace` lifts the selection. `J` and `L` shuttle, `K` holds. Shortcuts ignore focused fields.
