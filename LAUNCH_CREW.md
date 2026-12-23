# Studio Launch Crew on X

This is an opt in pilot. Keep ENABLE_HOSTED_MUSE=false and paid checkout closed.
Confirm Firebase, Neon with ledger.sql, the Vercel client IP header, object storage, OpenRouter, both GPU images and the weights volume on an isolated preview. Confirm ACE Step separately. The ACE worker currently requires a preview deployment.

## Open beta

Set ENABLE_X_CREW=true and ENABLE_OPEN_CREW=true on the isolated preview. Leave ENABLE_HOSTED_MUSE=false. No invitation hashes required. Set DAILY_FREE_CREDIT_CAP=100 and FREE_GPU_PILOT_USD=50. Use a dedicated provider key with its own spending limit. Check a verified account can claim once from the home page and that a repeat claim cannot stack. Disable ENABLE_OPEN_CREW to stop public enrollment. Disable ENABLE_X_CREW to pause sponsored Muse and music. Set FREE_GPU_PILOT_USD=0 to block all new sponsored reservations including GPU edits.

The application limits cumulative pilot reservations to $50 or a lower configured amount. Existing pilot entries count. Muse holds $0.50 per video attempt and $0.02 per image attempt. GPU jobs reserve two sandbox lifetimes before dispatch. This is an estimate for free jobs, excluding owner jobs, paid usage, hosting and storage. Check provider usage before sharing the public URL.

## Optional private fallback with ENABLE_OPEN_CREW=false

1. Run `node scripts/crew-links.mjs https://YOUR_PREVIEW_HOST 25` in a private terminal. Keep the output private. The first line contains only the digests to put in STUDIO_CREW_HASHES. The remaining lines are bearer links. Do not commit them or place them in public replies.
2. Set ENABLE_X_CREW=true and STUDIO_CREW_HASHES in the preview only. Redeploy the preview. Changing hashes revokes unused links only. The limit is 25 per batch. Rotating batches does not revoke existing accounts.
3. Use one invitation internally first. In an X reply, offer an invitation and send one unused link privately to each interested creator. First verified account to claim wins. If a login reloads the tab, reopen the original link. The token is removed from the address bar and held in memory.
4. Check the welcome balance of 10 images and 2 videos, plus 10 starter edit credits, one text only Muse Image 2 render, one text only Muse Video 2 render of 4 or 5 seconds, and one ACE Step sample up to 15 seconds. These are separate balances. No paid fallback. Further Muse use requires a personal key for an invited account during the pilot. Provider fees apply.
5. Repeat the claim from another account and try a second link on the first account. Both should fail. Check a failed sample permits at most one replacement. Inspect account balances, storage, provider usage and completed downloads before sending invitations.
6. Disable ENABLE_X_CREW and redeploy to stop invitations and sponsored Muse and music samples. Already granted edit credits remain. The existing GPU switches control those workers.

The existing 100 unit daily fuse and IP and account limits apply at reservation. Muse debits 5 units per video and 1 per image against this shared fuse, with the separate dollar allowances above. Music reserves 2 units plus a GPU hold. The fuse measures units, not dollars. Verify provider caps separately. No posting, messaging or live charges are automated by this script.
