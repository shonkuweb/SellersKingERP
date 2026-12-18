# Task for the AI coding agent in each e-commerce repository

Implement one-way, near-real-time sync from this website's backend to Sellers King ERP. Inspect this project's stack, schema, transaction boundaries, jobs and deployment conventions first. Implement the changes and tests in this repo. Preserve existing business logic. Do not deploy or send live data during development. Report the files changed, field mappings, setup commands, worker startup, backfill command and test results.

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
