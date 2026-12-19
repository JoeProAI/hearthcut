# Handoff assets for Codex Astra: DollarGIF brand + benchmark clips

Branch: `assets/dollargif-and-benchmarks`, cut from `origin/studio/cinema` at `b830ff9`.
Nothing here changes app code. It only adds files under `public/benchmarks/`, `public/brand/dollargif/`, `handoff/`, and this doc.

## 1. Benchmark clips

`studio/cinema` loads verified samples in `components/editor/use-editor.ts` (`loadBenchmark`) from
`NEXT_PUBLIC_BENCHMARK_ORIGIN + "/" + name + ".mp4"`. The five names it uses are
`720p.mp4`, `1080p.mp4`, `source.mp4`, `rife.mp4`, `seed.mp4` (see STUDIO.md line 9).
"Load rife" and "Load seed" first load `source.mp4`, then the named clip as the compare "after".

| Loader name | Repo path | Source file | Spec | Status |
| --- | --- | --- | --- | --- |
| `720p.mp4` | `public/benchmarks/720p.mp4` | `daytona-editor/benchmarks/ltx25_pro6000_demo.mp4` | 1280x704, 24 fps, 5.04 s, H.264 + AAC, 2,572,607 bytes | Exact copy, byte identical |
| `1080p.mp4` | `public/benchmarks/1080p.mp4` | `daytona-editor/benchmarks/ltx25_pro6000_1080p.mp4` | 1920x1088, 24 fps, 5.04 s, H.264 + AAC, 4,392,013 bytes | Exact copy, byte identical |
| `source.mp4` | `public/benchmarks/source.mp4` | Rebuilt from `grinch-upgrade/grinch_vertical_master.mp4`, 2.00 s to 7.00 s | 720x1280, 30 fps, 150 frames, 5.00 s, H.264 + AAC, 3,322,589 bytes | Rebuilt. The original 3.3 MB slice was never saved. Offset found by matching frames against the left half of `before_after_demo.mp4` (SSIM about 0.81 to 0.84, limited by the before/after re-encode and crop). |
| `rife.mp4` | not included | RIFE 4.26 stage B output (720x1280, 60 fps, 8,990,080 bytes per bench_metrics.json) | | Missing. Not saved anywhere on the box or in the repo. |
| `seed.mp4` | not included | SeedVR2 2x stage C output (1440x2560, 30 fps, 41,552,266 bytes per bench_metrics.json) | | Missing. Not saved anywhere on the box or in the repo. |

Original verified deliverables, untouched, under their own names:

| Repo path | Spec | What it is |
| --- | --- | --- |
| `public/benchmarks/originals/ltx25_pro6000_demo.mp4` | 1280x704, 24 fps, 5.04 s, 2,572,607 bytes | LTX-2.5 720p, 43.15 s, $0.0353 |
| `public/benchmarks/originals/ltx25_pro6000_1080p.mp4` | 1920x1088, 24 fps, 5.04 s, 4,392,013 bytes | LTX-2.5 1080p, 64.03 s, $0.0524 |
| `public/benchmarks/originals/before_after_demo.mp4` | 1920x1080, 60 fps, 4.95 s, 9,479,835 bytes | Side by side: raw 720p 30fps vs SeedVR2 2x + RIFE 60fps, labels burned in |
| `public/benchmarks/originals/hearthcut_bench_60fps.mp4` | 1440x2560, 60 fps, 5.00 s, 61,458,902 bytes | Final master, SeedVR2 2x then RIFE 60fps (stage D) |
| `public/benchmarks/originals/hearthcut_full_demo_v2.mp4` | 1920x1080, 30 fps, 41.07 s, 17,432,852 bytes | Full HearthCut demo reel v2 |

`hearthcut_bench_60fps.mp4` is 61.5 MB, over GitHub's 50 MB warning line but under the 100 MB hard limit.
It is the stage D output (SeedVR2 + RIFE), not the standalone RIFE or SeedVR2 output, so it was not renamed to `rife.mp4` or `seed.mp4`.

To turn the sample buttons on for local or preview builds, set `NEXT_PUBLIC_BENCHMARK_ORIGIN=/benchmarks` before `npm run build`.
Same origin, so no CORS setup is needed. Until `rife.mp4` and `seed.mp4` exist, "Load rife" and "Load seed" will show BENCHMARK MEDIA UNAVAILABLE.

## 2. DollarGIF brand assets

Source repo: `JoeProAI/dollargif` (private), `main` at `71f20c1` (Dec 7, 2026). Read only; nothing in that repo was changed.
The live files at https://dollargif.com/favicon.ico, /icon.svg, /apple-icon.png and /og.png are byte identical to the repo copies (checked Dec 19, 2026).

| Asset | DollarGIF repo path | Copied to | Notes |
| --- | --- | --- | --- |
| Wordmark | `components/Header.tsx` | `handoff/dollargif-Header.tsx` | Text only, no image file: `<Link href="/" className="mark" aria-label="dollargif home">dollar<i>gif</i></Link>`. "dollar" in marquee text color, "gif" in `--color-velvet-1` `#1424b8`. |
| Wordmark CSS | `app/globals.css` (`.mark`, `.mark i`) | `handoff/dollargif-wordmark.css` | `font: 900 30px/1 var(--font-display)`, `letter-spacing: .01em`; 22px on small screens. |
| Favicon SVG | `app/icon.svg` | `public/brand/dollargif/icon.svg` | Split-flap tile with a cyan `$`, velvet blue background. Live: https://dollargif.com/icon.svg |
| Favicon ICO | `app/favicon.ico` | `public/brand/dollargif/favicon.ico` | 16 and 32 px. Live: https://dollargif.com/favicon.ico |
| Apple touch icon | `app/apple-icon.png` | `public/brand/dollargif/apple-icon.png` | 180x180. Live: https://dollargif.com/apple-icon.png |
| OG image | `public/og.png` | `public/brand/dollargif/og.png` | Made by `og/make_og_booth.py` in the DollarGIF repo. |
| Anton font | `public/fonts/Anton-Regular.ttf` + `Anton-OFL.txt` | `public/brand/dollargif/fonts/` | Declared in `app/globals.css` as `@font-face` from `/fonts/Anton-Regular.ttf`. Declared but not used on the home page. |
| Display, body, mono fonts | `app/layout.tsx` | `handoff/dollargif-layout.tsx` | Loaded with `next/font/google`, no local files: `Big_Shoulders` (300/700/800/900, `--font-shoulders`), `Instrument_Sans` (`--font-instrument`), `IBM_Plex_Mono` (400/600/700, `--font-plex-mono`). |

This studio already loads the same three families through `@fontsource-variable/big-shoulders`, `@fontsource-variable/instrument-sans` and `@fontsource/ibm-plex-mono` in `app/layout.tsx`.

The studio's current `app/icon.svg` and `components/editor/Mark.tsx` are HearthCut marks, not the DollarGIF favicon or wordmark.

Brand rule from HANDOFF_CODEX_ASTRA.md: never market `dollargif.com` itself as AI, and leave the apex site untouched.

## 3. Pull these files into studio/cinema

```
git fetch origin assets/dollargif-and-benchmarks
git merge origin/assets/dollargif-and-benchmarks
```

Or take only some paths:

```
git checkout origin/assets/dollargif-and-benchmarks -- public/benchmarks public/brand/dollargif handoff HANDOFF_ASSETS.md
```
