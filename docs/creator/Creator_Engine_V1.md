# DollarGIF Studio | Creator Engine V1

**Product decision**  Open on the work. One clip becomes five playable edits and a cover. A creator should be able to say “I want the second attempt shorter” without learning a timeline, choosing a model or paying to see the result.

**Review build**  Open /takes on studio/cinema or open Six_Takes.html in Chrome. Use Add clip or drop a 2 to 30 second video up to 150 MB. Try Escalation, Cut to peaks, Beat 2, change its end and undo. Download the reply GIF and poster. Save a favorite, then import another clip. Nothing in this study calls a paid service.

The study uses 8 fps silent canvas previews, sampled motion, optional decoded audio energy, settling, approximate repeated scenes, motion following, manually entered evenly timed words, peak frame contrast, constrained commands, a JSON edit list and local style files. The surf sample has editorial copy. A style file can transfer a favorite format, pacing, shape, accent and the last supported command. It cannot reproduce arbitrary manual edits. This is a prototype. Everything below defines the production contract and release tests. No production database, pricing, worker, billing or domain changes are implied.

## 1 | First minute

**Start**  Keep the DollarGIF wordmark, midnight workspace, condensed titles and blue action color on studio.dollargif.com. Leave the apex alone. Lead with “Drop a clip. Get six takes.” Show a working example with a Sample badge. Keep Add clip visible while it loads. No login, model menu or paywall. Show local processing status and ask before sending media for cloud analysis.

**Reveal**  Use a stable three by two contact sheet, two columns on phones. Each card shows its actual first sequence on focus or hover, destination, length, and one reason. Tap opens a thumb reachable player with Play, sound toggle, Edit beat, Export and Share. Keep cards in fixed numeric order. Put a small “Your usual pick” marker on the preferred one. Show real completed cards immediately and name unfinished work. Never use sample footage inside a real project.

**Control**  The signal strip below the sheet links each peak to its source time, component scores and suggested arc. Tap a peak to audition another hook, then accept or undo. Start and end each have ±1.5 s buttons, frame nudges and a draggable edge. Keep playback anchored to the selected beat. Announce changes to screen readers. Provide keyboard navigation, visible focus, reduced motion, and text labels for all color states.

**Return**  After an export show the finished file, Copy remix link and Remember this take. On return, offer “Daily credits refreshed: upload fresh footage or spin a new take from yesterday's project”. Display the actual balance, next refresh and a real thumbnail only if the grant succeeded and the project remains available. If media expired, ask for the source again and retain only the recipe.

### Latency contract

Measure foreground wall time from file selection, including client decoding and any required transfer, to five playable edits plus the decoded poster, captions and framing ready. Count failures and timeouts. A placeholder or a missing required track fails the run. Target p95 below 60 s on supported 2 to 30 s H.264 clips up to 1080p, ≤150 MB, current desktop Chrome and midrange Android Chrome, separately. Report cold and warm runs, device, input duration, codec, network and analysis mode. Do not advertise this target until measured.

| Elapsed budget | Parallel work | Visible result |
| :--- | :--- | :--- |
| 0 to 3 s | Inspect duration, rotation, codec, audio, memory and handle access. Start sequential local decode. | Source frame, progress, cancel |
| 3 to 18 s | Build one 360p proxy, 8 fps features and mono audio in workers. Stream audio for consented word alignment and track likely subjects on the proxy. | Waveform, early peaks, draft hook |
| 18 to 35 s | Merge shot boundaries, speech, tracking, repeated attempts and outcome evidence. Compile six lists against the same frames. | Hook, montage, loop and cover ready as they finish |
| 35 to 50 s | Smooth crops, align words, inspect loop join and replan duplicate cuts. | Vertical and sound off ready |
| 50 to 60 s | Reserve for slow decode or one targeted retry. | All six usable or an explicit repair action |

Full resolution upload is independent of preview. Stream proxies, release old frames, cap decoded buffers, cancel stale work by project revision. Local mode uses downloaded models where supported. Missing speech recognition offers a transcript import or manual words. Count degraded output separately. For premium streams, upload resumable chunks, start with a selected 30 s window, process overlapping 30 s windows with 3 s overlap, deduplicate shared timestamps and reconcile arcs across windows. Show coverage and estimated completion. Never imply the first window represents an entire stream.

## 2 | Moment Finder

Normalize signals per clip using robust percentiles, reject flashes and camera shake, and keep absolute noise floors. Group adjacent peaks within 1.65 s. For each candidate start half a second before the peak, bounded by the shot. Score the following evidence on 0 to 1 scales.

1. Hook (45%). Weight subject acceleration, motion onset and scene novelty during the opening 0 to 3 s. Prefer an early readable change. Exclude hard cuts alone.
2. Reaction (25%). Compare onset, voice or crowd change and energy against the preceding local baseline. Search from 250 ms before to 750 ms after. A steady loud track should not win. Distinguish silent from undecodable. For missing audio renormalize available weights and flag reduced confidence.
3. Payoff (30%). Look for the consequence, completion of speech, stable result or reaction, then a natural exit. Penalize truncation, obscured results and cuts during a word. Settling alone cannot establish a win.

Display Impact, Reaction Spike or Clean Payoff with the three component values. Let a creator mark a missed event or exclude a false positive. Store score version and source timestamps. A quiet clip gets a suggested manual anchor instead of a fabricated impact.

**Arc pass**  Group similar setups by subject, scene and action. Link chronologically only when an attempt ends and the scene resets. Score a path by setup similarity, reset confidence, increasing stakes and terminal payoff. Keep the best two to four attempts plus the final result. Require explicit outcome evidence such as a changed scoreboard or confirmed result before labeling failures and a win. Otherwise show “3 Try Arc · check ending” with playable beats. Let users change the final attempt. On unrelated footage assemble a chronological setup, build and payoff, never invent attempts.

## 3 | Six export contracts

| Take | Edit decision | Acceptance check |
| :--- | :--- | :--- |
| 01 Cold Open Hook | Start at max(0, peak minus 500 ms). Preserve impact audio and the first complete reaction. X or TikTok MP4. | Peak visible within 500 ms. Never cut a word at the end. |
| 02 Escalation Montage | Compress earlier attempts into progressively shorter beats, approximately 900, 650 and 450 ms. Hold the final outcome through resolution. Preserve order and use short audio fades. | Distinct lead ins and an untruncated last beat. With one attempt use meaningful setup and result, never repeated padding. |
| 03 Seamless Loop / Reply GIF | Search 2 to 5 s around the action for matched appearance, motion direction and velocity. Test the seam twice. Blend only if it improves the join. Offer silent GIF and looping MP4 for X and Discord. | Fit the destination size budget by adjusting palette, scale and fps. If the seam fails, offer alternate boundaries or a labeled reverse loop. |
| 04 Smart Vertical | Track chosen face, person or object per shot. Smooth a 9:16 crop, respect text safe areas and reset at cuts. Offer tap to lock. | Keep a chosen subject visible on ≥95% of labeled frames. Fit the entire source on a padded canvas for ambiguous subjects. Never silently center crop. |
| 05 Sound Off Story | Combine speech activity and visual action. Remove idle gaps over 450 ms with 120 ms handles. Map verified word timestamps through cuts. Highlight one active word, ≤2 lines, high contrast, safe margins. | No chopped speech. Aim for ≤150 ms word timing error at p95. On silent footage use confirmed action labels or creator copy, never invented dialogue. |
| 06 Peak Action Poster | Reinspect full frames within 500 ms of peak. Rank subject sharpness, expression, exposure and clean composition. Apply bounded contrast and optional bold editable title. | PNG or JPEG with no transition smear, clipped title or unsafe edge text. |

Reject duplicates when two video plans share over 85% of their source intervals in the same order without a meaningful timing, crop, caption or loop difference. Replan once using a secondary anchor. If evidence is insufficient, expose the specific repair (“Pick the subject”, “Add words”, “Choose a payoff”) and exclude that card from ready counts. Six postable outputs is a quality test, not a promise for an empty recording.

## 4 | Director Mode

Use commands to produce a proposed edit list diff. Run a deterministic parser for the common verbs. For ambiguous input ask one pointed question such as “Use the three impacts at 2, 5 and 9 seconds?” An optional OpenRouter planner may receive consented event metadata only and must return validated operations. Never execute free text, accept arbitrary URLs or send credentials in an edit. No model call is needed for a trim.

Example for a 12 second source with three confirmed crashes. “Cut 0.3s before every crash and let the last one play out” yields the following production revision. Times are integer milliseconds in half open source intervals. The prototype serializes seconds and requires conversion.

```json
{
  "schema": 1, "take": 2, "revision": 8, "parent": 7, "source": "clipA",
  "beats": [
    {"id":"a","inMs":1700,"peakMs":2000,"outMs":2650},
    {"id":"b","inMs":4700,"peakMs":5000,"outMs":5650},
    {"id":"c","inMs":8700,"peakMs":9000,"outMs":12000}
  ],
  "ops": [{"kind":"zoom","beat":"b","atMs":5000,"scale":1.2,"rampMs":450}]
}
```

“Trim all dead air” intersects active ranges with selected beats and remaps words. “Zoom 120% on impact” adds an eased envelope around the selected peak. “Make it loop seamlessly” proposes matched endpoints, previews the join and preserves the previous version. Show a before and after duration and highlight changed beats. Resolve conflicting commands before applying. Undo restores the parent. Manual edits lock the changed beat against later automatic suggestions.

Validate source ownership, time bounds, frame rounding, zoom limits and loop length. Enforce optimistic concurrency on revision. Cache decoded media by workspace, asset hash and sample time. Key rendered segments by source range, crop, word timing, effects and renderer version. A change to beat B invalidates B and any touching transition only. Recompose the timeline locally. Target p95 under 2 s to the changed frame. Final exports take an immutable revision snapshot.

## 5 | Darkroom, sharing and economics

**Personalization**  Remember explicit favorites, pacing multiplier, caption font, accent, placement, preferred aspects per destination and reusable operations. One personal profile is free. Premium adds named versions and synchronized preset collections. Ask “Remember this take?” after export. Favor explicit wins over incidental clicks. Suggested ranking weights are 4 for marked winner, 2 for share and 1 for completed export, decayed over 30 days, capped per project. Do not infer social performance from a download. Apply pacing and safe defaults on the next upload, preserve all six roles and allow Reset and Delete. Manual choice outranks inferred preference.

**Remix**  Share creates a revocable /r/{opaqueToken} page with the approved finished rendition, creator attribution and one primary button, “Apply this exact edit style to my clip.” Include the URL in the share payload and copied text, with Copy link fallback. A raw downloaded file cannot guarantee a clickable link. Never publish the original, private notes, underlying transcript or keys. Strip location metadata. Share a frozen recipe with relative event anchors, durations, transition envelopes, crop rules, caption styling and selected format. Rebind to the visitor's own moments and words. If an anchor is missing, ask for one tap to replace it.

Allow guest import and preview before authentication. Preserve local media and EDL through sign in with a short lived, single use claim bound to the guest session and recipe. Require verified sign in for a remix export. Credit the original creator only after the first successful qualifying export by a distinct verified account. Proposed bonus is 1 expiring promotional credit per creator and visitor pair, at most 5 per creator per UTC day. Reject self referrals, replays and linked abuse. Hold suspicious clusters for review. Share revocation stops new claims. Use a compensating ledger event for reversals.

**Proposed entitlement policy, inactive until approved**

| Trigger | Free Launch Crew | Upgrade |
| :--- | :--- | :--- |
| First visit | All six local previews, edits and local GIFs at zero credits. Guest remix previews included. | No prompt until a paid action. |
| Verified account | 10 starter credits once. Refill the free balance up to 2 each UTC day if below 2. Never erase unused starter credits or stack daily grants. | Purchased credits remain independent. |
| Standard export | One daily or starter credit for one hosted 720p export up to 30 s. Prior browser exports and BYOK remain zero Studio credits. | Show price, balance after and reset time before reserve. |
| Premium action | Show the real finished preview first. | Quote 1080p, 4K, 60 fps and Export all six by duration and compute cost. Allow purchased credits or premium allowance. Include five appropriate files and a still, with individual retry. |
| Membership | Single active profile and short uploads. | Long form and streams, priority queue with fair sharing, named presets, clean output. Label upscaling and interpolation honestly. |
| Watermark | FREE_WATERMARK_ENABLED=false during testing. Keep “Free Launch Crew (Early Access · No Watermark)”. | Premium always clean. If the switch changes, disclose the corner mark before export. |

Use a separate daily grant rule. The existing optional previous day spend refill does not ensure daily access. Replace that condition behind a new flag, never run both rules. Spend expiring promotions first, then free, then paid only with confirmation. Keep existing packs unchanged. Provide an export quote before charging, never auto buy, never imply unlimited GPU time. Keep Muse hosted off, respect existing provider routing, and disclose that BYOK providers may bill separately.

Reserve credits and enqueue an outbox entry atomically. Require verified account, IP and account throttles, workspace ownership and the global DAILY_FREE_CREDIT_CAP=100 before any subsidized GPU claim, including promotional spend. Serialize global and workspace counters in consistent order. Count outstanding reservations. The cap measures credits, not a guaranteed dollar ceiling. Track actual worker seconds and a separate spend cutoff. On exhaustion preserve local previews, paid jobs and BYOK. Offer tomorrow's reset or explicit paid use. Verify worker callbacks, settle once per output, release failed reservations, reconcile abandoned leases and never double charge retries. Limit worker scale by funded reservations and measured cost. No speculative GPU starts.

## 6 | Production data model

Extend the existing workspace ledger, not a second wallet. Use UUID primary keys unless stated, UTC timestamps, workspace text referencing studio_accounts, private object keys, integer source milliseconds, and schema validated JSON. All child records inherit the parent workspace via composite foreign keys. Deny direct public table and bucket access. Server routes check authenticated membership or a narrowly scoped guest capability on every read and write.

| Relation | Required fields and integrity |
| :--- | :--- |
| projects | id, workspace, owner_id, source_key, source_hash, duration_ms, consent, status, expires_at, created_at. Index owner and last edit. Guest files remain local until claimed. |
| analyses | id, project_id, model_version, coverage_ranges, proxy_key, audio_state, words_key, tracks_key, status. Unique project and version. Partition long sources by window. |
| moments | id, analysis_id, start_ms, peak_ms, end_ms, hook, reaction nullable, payoff, score, reason, confidence, confirmed. Check ordered bounds and scores in [0,1]. Index analysis and peak. |
| arcs and arc_beats | arcs(id, analysis_id, outcome, confidence, confirmed). arc_beats(arc_id, ordinal, moment_id, role). Unique ordinal and moment within an arc. |
| takes and revisions | takes(id, project_id, format, head_rev, status), unique project and format 1 to 6. revisions(take_id, rev, parent_rev, edl_json, recipe_version, created_at), primary key take and rev. Immutable. |
| profiles, presets, signals | profiles(user_id, pace, captions_json, ratios_json, preferred_format, learning_enabled). presets(id, owner_id, name, version, recipe_json). signals(id, user_id, take_id, kind, at), deduplicate event id. |
| shares and remix_claims | shares(id, token_hash unique, creator_id, take_id, rev, public_render_key, recipe_json, revoked_at). remix_claims(id, share_id, guest_hash, expires_at, visitor_id, export_id, claimed_at). Single use atomic claim. |
| exports and outbox | exports(id, workspace, take_id, rev, batch_id, output_spec, quote_id, rate_version, reserved, funding, priority, state, output_key, lease_until, idempotency_key). Unique workspace and idempotency key. outbox(export_id, attempt, sent_at). Index state, priority and age. |
| grants and rewards | grants(workspace, kind, period, amount, expires_at, ledger_id), unique workspace, kind and period. rewards(creator_id, visitor_id, qualifying_export_id unique, ledger_id, status), unique creator and visitor, forbid matching identities. |
| existing ledger | studio_accounts holds balance state. studio_entries records each grant, reserve, settle, release and reversal under unique operation IDs. studio_free_claims records job, workspace, hashed IP, credits, time and refund state. Reconcile balances against events. |

Production API boundaries: POST /projects issues scoped upload rights. POST /projects/{id}/analyze starts one versioned analysis. GET /projects/{id}/events streams progress and take readiness. PATCH /takes/{id} requires base revision and operations. POST /quotes returns price and expiry. POST /exports validates quote, revision and idempotency key. POST /shares freezes the sanitized recipe. GET /r/{token} resolves only approved public fields. POST /remixes/claim consumes the guest nonce. An internal completion transaction settles the export and enqueues the reward. Never trust client cost, tier, owner or reward amount.

Keep guest previews in memory. Proposed guest claim lifetime 30 minutes, signed source retention 7 days by default, explicit opt in for longer storage. Show expiry before upload. Deleting a project revokes shares, cancels jobs, purges derivatives and removes learning signals. Retain only required accounting records. Never record raw media, commands, captions, tokens or keys in analytics.

## 7 | V1 build order and launch gates

1. **Browser study, present in this branch.** Review the six cards, score explanations, editable lists, exports and local favorite. Keep /takes separate from the primary editor. Fix any mistaken interpretation before adding compute.
2. **Media quality.** Add worker based sequential proxies, decoded audio playback, word alignment, subject tracking and outcome verification. Add manual anchors and one beat invalidation. Test speech, gaming, sports, quiet footage, camera shake, portrait rotation, variable frame rate, overlapping subjects and repeated failures. No automatic win labels without evidence.
3. **Persistence and exports.** Add versioned project tables, account policies, daily ledger migration and queue outbox behind separate disabled flags. Connect existing worker only in staging. Compare preview to final frame boundaries. Exercise concurrent last credit, day rollover, timeout, partial batch, duplicate callback and refund. Validate cold worker cost before enabling 4K or streams.
4. **Acquisition and return.** Add profile learning, public rendition permissions, guest claims, referral controls and return cards. Test signed out mobile remix through sign in, deletion, revoked links, self referral and concurrent claims. A guest must see an actual edit before the first account prompt.
5. **Limited release.** Run 100 representative short uploads per device class with separate cold and warm distributions. Require p95 below 60 s, edits below 2 s, no duplicate charges or unauthorized reads. Use at least 20 creators with their own clips. Require ≥80% of eligible sessions rated all six usable without structural recutting. Report excluded and degraded sessions separately. Review the weakest format, not just the average. Roll back by disabling the affected feature and honoring funded jobs.

Track selection, first playable take, all ready, repair requested, beat changed, export completed, link opened, guest preview, remix export, reward settled, return next day, paid quote accepted and actual cost per successful export. Primary business metric is creators exporting on two distinct days in seven. Compare first export, second day use and paid conversion against the existing editor. Do not claim retention lift from preview speed alone.

**Deployment boundary**  No new environment variables are needed for the isolated prototype. Keep main, apex, live DNS, Vercel production, billing and hosted services unchanged until approved. Proposed release flags for analysis, daily grants, hosted exports, remix rewards and stream ingestion must default off and have independent kill switches.

### Review evidence

44 automated tests passed and the Next production build passed with NEXT_PUBLIC_BENCHMARK_ORIGIN=/benchmarks. In headless Chromium the standalone study displayed the six canvases in 3.99 s for the 5 s 720p benchmark and 15.13 s for a repeated 29.9 s version. The local Next route took 2.87 s on the short benchmark. These are individual warm page observations measured from file input through the new project label and two animation frames, with the full sampled buffer available. They exclude semantic models, network and hosted export. Checks also covered 1440 and 390 CSS pixel layouts, a multi beat command, a trim, a saved favorite, GIF and PNG downloads. Phone width emulation is not a device performance test.
