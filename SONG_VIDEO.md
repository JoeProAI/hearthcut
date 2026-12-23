# Song to Video

Studio mode for turning a finished song into a beat-locked music video. Open `/?song=1` or choose **Song to Video** on the Studio home.

Dry-run is the default. The browser decodes MP3/WAV/M4A with the Web Audio API and sends a compact beat payload, so planning does not need a server `ffmpeg` binary or a 25 MB request body. Files over the Vercel 4.5 MB cap upload through the existing studio R2 helpers when `STUDIO_BUCKET` is set. Dry-run builds the beat grid, paints mock keyframes, shards a multi-GPU plan, and spends **$0**. When the server has `ffmpeg`, it also writes 16:9 and 9:16 files. On Vercel, dry-run returns a storyboard preview synced to the uploaded song.

## Dry-run

```bash
npm run dev
```

1. Open Song to Video.
2. Keep the studio demo track, or upload MP3/WAV/M4A. Songs under 3 MB upload inline. Larger files use studio storage; if that PUT fails, retry or use a smaller file.
3. Analyze beats and build the storyboard. Suno now locks most public downloads, so paste a URL only when it still works; otherwise download the MP3/WAV and drop it in the uploader.
4. Lock or regenerate keyframes before any GPU pass.
5. Choose **Dry-run multi-GPU plan · $0**.

`POST /api/song` with `{ "demo": true, "action": "plan" }` returns the same plan. Uploaded songs post `{ "analysis": { "durationSec", "bpm", "beats", "energy" } }`. Songs up to 3 MB also send the audio so the job can assemble a dry-run preview. Larger songs upload through a presigned studio URL under the caller's signed-in workspace or an HttpOnly anonymous `hc_song` session. `POST /api/song` only reads an `audioName` / `audioKey` from that same session prefix. `GET`/`PATCH`/`POST /api/song/:id` and `?export=` return 404 unless the caller owns the job. `POST /api/song/:id` with `{ "action": "dry-run" }` finishes the $0 pass. Job records persist in Neon when `DATABASE_URL` is set, otherwise Upstash/KV, with an in-process fallback for local tests. Raw base64 audio is never written into those records. After dry-run or a finished, failed, or rejected live job, the temporary uploaded audio object is deleted. Abandoned intake keys expire after one hour and are swept on later song requests. If `STUDIO_BUCKET` is set, add an R2 lifecycle rule that expires the `song-audio:` prefix after one day as a second cleanup. Exports land in `STUDIO_BUCKET` when that bucket is configured.

## Live Daytona

Leave `ENABLE_SONG_VIDEO=false` until a separately authorized spot run. Live mode still uses the existing Daytona guardrails:

- create from a public image, never a snapshot
- `spot=true`, verified immediately after create
- `autoStopInterval=15`
- hard per-job song cap (`SONG_VIDEO_CREDIT_CAP_USD`, default 25, operators may only lower it)
- each sandbox still respects the existing $5 shot/job ceiling
- sandbox deletion on success and on error
- shards launch together, takes are copied off the sandbox before delete, then both aspects are assembled and stored
- live launches reserve studio credits first and refund if the job fails
- `POST /api/song` and `POST /api/song/:id` use the existing Upstash `allowBurst` render limit

Existing cinema editor jobs, Reaction GIF export, Stripe packs and Launch Crew limits are unchanged.

## Worker modules

- `worker/beat_analyze.py` — BPM and beat timestamps, librosa when present, otherwise stdlib
- `worker/song_render.py` — 3 takes per shot with the same LTX-2.5 distilled runtime and `/weights` layout as `worker/shot.py`. Set `SONG_ALLOW_STANDIN=1` only for local worker checks without the volume.
- `worker/song_assemble.py` — best-take concat, optional SeedVR2/RIFE when those tools are on the image, film grade, loudnorm, 16:9 and 9:16
