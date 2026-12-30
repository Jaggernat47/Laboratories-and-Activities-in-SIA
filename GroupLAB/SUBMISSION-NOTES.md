# ThreadSync Submission Notes

## System Testing Observations

Record observations during live testing:

- Test 1: ___
- Test 2: Cloudinary image URL: ___
- Test 3: Existing image unchanged: ___
- Test 4: New Cloudinary URL: ___
- Test 5: URL edit worked: ___
- Test 6: Uploaded image count: ___
- Test 7: Placeholder URL: ___
- Test 8: Hoodie appeared locally: ___
- Test 9: Edited price appeared locally: ___
- Test 10: Cloud order exists: ___
- Test 11: Quantity changed a second time: ___
- Test 12: Recovery after network failure: ___
- Test 13: Large image rejection alert: ___
- Test 14: Three offline sales synchronized: ___
- Test 15: Product appeared after reseed and resync: ___

## Task C Analysis

The sync-down process uses a 60-second cron schedule, so an add or edit will normally appear on the local POS between 0 and 60 seconds after it reaches the cloud. Network traffic and Render cold starts can add delay. The sync-up process uses a 30-second schedule, so the local sale should be reflected in the cloud within approximately 30 seconds, plus network latency. If both intervals were five seconds, synchronization would be more current but would increase API calls, database load, bandwidth, contention, and cost. A “Force Sync” button would call explicit sync endpoints immediately. It would help operators recover quickly or test connectivity, but it could create extra load or conflict with scheduled jobs, so the API should enforce one sync at a time and avoid duplicate work.

## Task I Production Value

A sync audit log provides time-ordered evidence of successful and failed synchronization attempts. It helps administrators identify delayed inventory updates, repeated retries, service outages, or which local orders reached the cloud. Without a log, operators must infer failures from missing inventory or orders and inspect multiple databases manually. The log should include timestamps and enough context to correlate a change with a product or order, while avoiding secrets and connection strings.

## Task J Reflection

Binary images do not belong in a PostgreSQL application database. Database rows also hold indexes and backups, so large blobs increase storage, memory pressure, network transfer, snapshot time, and backup cost. Cloudinary stores media separately and distributes it through a CDN, keeping app database queries lightweight while serving cached images near users. Cloudinary also performs transformations such as resizing, cropping, quality optimization, and format conversion, including AVIF and WebP, so clients receive smaller and more appropriate responses. Database backups do not need to duplicate delivery data, although the database should retain the image URL and ideally the provider public ID.

In PostgreSQL, `ON CONFLICT ... DO UPDATE` identifies a conflicting unique key and updates the existing row instead of failing or creating a duplicate. For example, if cloud product ID 5 changes its price, sync-down updates local product 5. Without it, a plain `INSERT` for the same ID would violate the primary key and stop the sync.

Sync-down pauses while unsynced local sales exist to reduce conflicting inventory updates and preserve the order-of-operations between a local sale and later cloud inventory. If sync-down ran anyway, a new sale could be entered locally, then cloud inventory could be copied over and overwrite the correct local quantity before the sale reaches the cloud. It could then appear as though the sale was never made locally. In a concrete example, local stock is 10, and a cashier sells 2. The local quantity becomes 8 but remains unsynced. If cloud inventory is still 10, sync-down could copy 10 to the local database until sync-up completes.

A “Force Sync” button should call a `POST /api/force-sync` endpoint in the local API. The frontend should button-disable while the request is in progress and display success or failure. The endpoint should first attempt sync-up for unsynced sales and then sync-down only after the sales are marked synced, matching the automatic logic. Its trade-offs are lower latency and stronger operator control, balanced against extra load, possible repeated API calls, and races if multiple users trigger it. A mutex or “sync already in progress” response would prevent concurrent execution.

A UNIQUE constraint on cloud `sync_id` ensures a POS order with local identifier `POS-123` can be inserted only once. Its idempotency prevents duplicate cloud orders and duplicate inventory deductions after retries, restarts, network timeout responses, or manual reruns of sync-up. It addresses duplicate-submit bugs and makes repeated delivery safe.
