# Studio generation pilot

The preview keeps 10 images and 2 five second clips per verified account. Browser editing and standard exports never touch this budget. Paid plans, owner renders, Muse and personal keys have separate funding. The pilot does not transfer funds or configure a Daytona account spending limit.

## Pilot controls

* FREE_GPU_PILOT_USD defaults to 500 across accounts sharing the ledger. Lower this value or set it to 0 to suspend new free GPU reservations. Values above 500 cannot raise the ceiling.
* DAILY_FREE_CREDIT_CAP defaults to 100 units alongside existing account and IP throttles.
* Every new free claim reserves both possible 15 minute worker lifetimes at the configured high hourly rate inside the existing ledger transaction. Confirmed first attempt completion settles elapsed time including startup and idle time. Uncertain cleanup, failures and retries retain the full hold. Provider charges may differ. Compare against invoices before releasing any held budget.
* ENABLE_BACKGROUND_RENDERS=true permits clean sandbox reuse within one server instance for the same account and configuration for 10 seconds. STUDIO_WARM_REUSE=false disables it. Model processes still restart. Cross instance requests may need fresh workers.
* No new database tables are needed on installations with ledger.sql already applied. To inspect the budget, run this read only query on that ledger.

```sql
SELECT entry->>'pending' AS pending, count(*) AS jobs,
       sum((entry->>'micros')::bigint)/1000000.0 AS reserved_usd
FROM studio_entries WHERE id LIKE 'pilot:%' GROUP BY 1;
```

## Measure before enabling sales

Use a private operator environment with DAYTONA_API_KEY, DAYTONA_WEIGHT_VOLUME_ID, STUDIO_COMFY_IMAGE and HEARTHCUT_GPU_IMAGE. Check the licensed SDXL checkpoint and LTX weight files listed in worker/shot.py are present and both private worker images contain the expected dependencies. Never send secrets to the browser.

Run `node --import tsx scripts/benchmark-generation.ts --run` to launch two sequential billable spot jobs. The command validates local output inside each worker, deletes the sandbox and prints an elapsed cost estimate. These operator benchmarks are separate from free user claims. Compare sandbox IDs with Daytona usage. Include failed jobs, startup, idle time, retries, storage and transfer when setting unit costs. Do not substitute historical warm timings.

Run `node --import tsx scripts/plan-margins.ts IMAGE_USD VIDEO_USD OTHER_USD` with numeric measured costs per successful image, per successful five second clip and remaining overhead per account. The script exits unsuccessfully if any paid plan falls below 60% at full usage. Standard domestic card and subscription fees are rounded up.

STUDIO_IMAGE_COST_USD, STUDIO_VIDEO_COST_USD and STUDIO_OTHER_COST_USD must all be positive for test checkout. Only profitable offers meeting the target may start test checkout. These inputs are operator supplied, not automatically audited. Live plan checkout remains closed. Legacy credit packs are separate. Before any live launch, confirm current processor fees, premium model costs and refund policies.
