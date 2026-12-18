# Task for the AI coding agent in each e-commerce repository

Implement near-real-time sync from this website's backend to Sellers King ERP. Inspect this project's stack, schema, transaction boundaries, jobs and deployment conventions first. Implement the changes and tests in this repo. Preserve existing business logic. Do not deploy or send live data during development. Report the files changed, field mappings, setup commands, worker startup, backfill command and test results.

## Configuration

Use server secrets STRATA_SYNC_URL (complete endpoint ending in /api/v1/sync) and STRATA_STORE_KEY (unique to this website). Add empty placeholders to the example environment file. Never expose secrets to browser code, logs, git or chat. Allow HTTP only on loopback for development. Use HTTPS with verified certificates otherwise. Disable redirects. Do not send cookies or an Origin header. No ERP login is required.

## Wire format

POST one JSON object per request to STRATA_SYNC_URL with these headers, substituting the key at runtime.

    Content-Type: application/json
    Authorization: Bearer <STRATA_STORE_KEY>

Examples of the three separate request bodies

    {"type":"stock","id":"variant-17:main","version":1,"data":{"sku":"TS-17","name":"Blue tee","imageUrl":"https://shop.example.com/images/blue-tee.jpg","location":"main","quantity":12}}
    {"type":"order","id":"order-81","version":1,"data":{"createdAt":"2026-12-18T09:00:00Z","status":"paid","customerId":"customer-9","currency":"INR","totalMinor":199900,"items":[{"sku":"TS-17","quantity":2,"unitMinor":99950}]}}
    {"type":"customer","id":"customer-9","version":1,"data":{"createdAt":"2026-12-18T08:55:00Z"}}

Use exactly these field names and no extras. Keep each request below 256 KiB. All strings are nonempty and at most 256 characters. IDs are stable strings unique within a store and type. Use UTC ISO 8601 timestamps ending in Z. All numbers must be JSON safe integers. Each request replaces the full record. Increment version strictly per type and ID starting at 1 for every new state. Persist it across restarts. Never reuse a version for different content. Avoid timestamps as version counters.

- stock — absolute available quantity per variant and location, including zero. Name, location and imageUrl are optional. Include data.imageUrl on every stock snapshot when available. Prefer the variant image, then the primary product image. Resolve relative paths to stable public HTTPS URLs (maximum 2048 characters, no credentials). Omit the field if unavailable. Sync image changes even when quantity stays the same. For existing inventory, resend every current stock record with the same ID and a higher version after deploying the updated ERP. Use a stable fallback SKU when missing. Send zero for retired items. Handle checkout, cancellations, returns, restocks, manual edits and imports.
- order — send on creation and every change, including cancellation, refunds and fulfillment. Include current status, creation time, three-letter uppercase currency, nonnegative total and unit prices in currency minor units, and full items array with positive quantities. Omit customerId for guest orders. Use decimal-safe money conversion.
- customer — send after successful account creation across all signup flows. Send only ID, version and creation time by default. The receiver allows optional name and email only if specifically approved by the owner. Never send credentials, password hashes, payment details, addresses, session tokens or entire database rows. Customer records do not create ERP logins.

## Reliability

Persist snapshots and their versions in a durable outbox in the same transaction as the source change. Serialize updates per record. If transactions are unavailable use the project's durable change stream or document the limitation. Deliver promptly after commit from a background worker without blocking checkout or signup. Reuse existing infrastructure where possible. Keep pending work while the ERP is offline. Use bounded timeouts and exponential backoff with jitter for timeouts, network errors, 429 and 5xx. HTTP 200 with applied true means saved. HTTP 200 with applied false means equal or older version, acknowledge it too. On 401 pause and alert for configuration repair. Quarantine other permanent failures for review and replay. Log only safe metadata.

Provide an explicit resumable initial backfill and reconciliation command for current stock, orders and customer creation records. Use the same versioning mechanism and read current state under the same lock so backfill cannot overwrite newer changes. Do not run against production without owner approval.

Test against a mock receiver with synthetic records. Cover rollback, retries, duplicate and reordered updates, a signup, an order changing stock, a cancellation, token failure and recovery, and backfill during concurrent changes. Provide steps to verify all three counters in ERP under Profile → Store connections → Refresh status.

## Required two-way order status integration

Deploy the ERP update first. Extend the website worker and admin backend as follows. Keep STRATA_SYNC_URL and STRATA_STORE_KEY unchanged.

1. Include data.allowedStatuses in every order snapshot, an array of up to 50 exact status strings the ERP operator is permitted to select from the current state. Example order data includes "status":"processing","allowedStatuses":["packed","cancelled"]. Use the site's actual transitions. Send [] for final orders. Omission means read-only. Never authorize refunds, payment capture or marking an unpaid order paid through this interface.
2. Every 5 seconds POST {"action":"poll"} to /api/v1/order-changes on the same origin as STRATA_SYNC_URL with the same Bearer key and JSON headers. The key can retrieve that store's pending status requests only. Example response is {"changes":[{"commandId":"uuid","orderId":"order-81","version":4,"status":"packed"}]}. Up to 50 pending changes are returned per poll. Delivery is at least once.
3. For each command, lock the matching order, deduplicate by commandId, compare its current sync version with version, and revalidate the requested transition using the website admin's own permission and business rules. Never overwrite a newer change. Call the existing admin status service so the website database, admin UI, stock effects and notifications stay consistent. Audit as an ERP request. Persist the processed command ID and latest full order snapshot in the transaction with a strictly greater version. Run side effects once. Invalidate admin caches and publish the usual UI update.
4. Immediately deliver the new snapshot to /api/v1/sync through the durable outbox. A newer matching status confirms the change. A newer different status signals a conflict. For a duplicate processed command, retry the snapshot delivery only. For a stale version, resend the current newer snapshot. For a permanent business rejection POST {"action":"reject","commandId":"uuid"} to /api/v1/order-changes. For transient failures retry without rejecting.
5. Provide the exact website deployment and worker commands. After deployment backfill current orders with allowedStatuses and stock with imageUrl, keeping IDs and increasing versions. Test with a staging order in both directions, including duplicate polls, concurrent admin edits and rejection. Verify the actual admin panel reflects a successful change. Do not use live orders for testing.
