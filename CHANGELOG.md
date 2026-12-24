# Release notes

## 2026-12-24 · AI Builder

- [Draft a private chain endpoint](README.md#draft-an-endpoint-in-ai-builder) from a description, check the proposed sources and preview live data before publishing. The SDK and CLI remain at 2.0.0.

## 2026-12-24 · Developer quickstart

- [Compare two live block responses](README.md#try-a-request-before-creating-a-key) in Playground and carry the request into Builder.
- Check your first private request and key quotas in the [developer dashboard](https://veylo.run/console). SDK and CLI versions remain at 2.0.0.

## 2026-12-24 · Token alerts example

- Run [alerts.mjs](alerts.mjs) to open a mainnet token report and supply monitor. With `--live`, the example also prepares deployer and market rules from catalog reads.
- [Review the alert workflow](README.md#token-alerts), including the five Automation Builder presets and the difference between a chart snapshot and the alert baseline.
- Added offline tests for missing readings, mismatched pools and small USD values. The SDK and CLI remain at 2.0.0.

## 2.0.0

- Use the CLI to preview and publish templates, inspect releases and roll back with an ETag.
- Create, read, update and delete managed records from Node.js or Python. Pass an idempotency key on create and a version on updates.
- Manage secrets with a dedicated scope and fetch application values with a separate read key.
- Verify signed API responses on your backend. Verification is opt-in.
- Retain the typed catalog, paginated reads, custom endpoints and usage metadata.

### Moving from 1.x

Existing catalog method names and the SDK localhost default are unchanged. Set VEYLO_BASE_URL to https://veylo.run for hosted workloads. The CLI uses the hosted service by default. Issue separate scoped keys for the new write operations.
