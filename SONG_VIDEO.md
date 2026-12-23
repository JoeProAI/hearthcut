# Song to Video

Studio mode for turning a finished song into a beat-locked music video. Open `/?song=1` or choose **Song to Video** on the Studio home.

Dry-run is the default. It analyzes audio, builds the beat grid, paints mock keyframes, shards a multi-GPU plan, assembles 16:9 and 9:16 files with FFmpeg, and spends **$0**.

## Dry-run

```bash
npm run dev
```

1. Open Song to Video.
2. Keep the studio demo track, or upload MP3/WAV/M4A.
3. Analyze beats and build the storyboard.
4. Lock or regenerate keyframes before any GPU pass.
5. Choose **Dry-run multi-GPU plan · $0**.

`POST /api/song` with `{ "demo": true, "action": "plan" }` returns the same plan. `POST /api/song/:id` with `{ "action": "dry-run" }` finishes the $0 assemble.

## Live Daytona

Leave `ENABLE_SONG_VIDEO=false` until a separately authorized spot run. Live mode still uses the existing Daytona guardrails:

- create from a public image, never a snapshot
- `spot=true`, verified immediately after create
- `autoStopInterval=15`
- hard per-job song cap (`SONG_VIDEO_CREDIT_CAP_USD`, default 25, operators may only lower it)
- each sandbox still respects the existing $5 shot/job ceiling
- sandbox deletion on success and on error

Existing cinema editor jobs, Reaction GIF export, Stripe packs and Launch Crew limits are unchanged.

## Worker modules

- `worker/beat_analyze.py` — BPM and beat timestamps, librosa when present, otherwise stdlib
- `worker/song_render.py` — 3 takes per shot, LTX-2.5 when weights exist, lavfi stand-in otherwise
- `worker/song_assemble.py` — best-take concat, loudnorm, 16:9 and 9:16
