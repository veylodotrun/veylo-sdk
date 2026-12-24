# Release notes

## 2.0.0

- Use the CLI to preview and publish templates, inspect releases and roll back with an ETag.
- Create, read, update and delete managed records from Node.js or Python. Pass an idempotency key on create and a version on updates.
- Manage secrets with a dedicated scope and fetch application values with a separate read key.
- Verify signed API responses on your backend. Verification is opt-in.
- Retain the typed catalog, paginated reads, custom endpoints and usage metadata.

### Moving from 1.x

Existing catalog method names and the SDK localhost default are unchanged. Set VEYLO_BASE_URL to https://veylo.run for hosted workloads. The CLI uses the hosted service by default. Issue separate scoped keys for the new write operations.
