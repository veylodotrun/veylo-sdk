# Veylo SDK & CLI

**Developer tools for Robinhood Chain** · Node.js 20+ · TypeScript · Python 3

Read live chain data, deploy a template, write records and verify signed API responses. Both clients use their language's standard library. The Node package includes the CLI and typed methods for 61 catalog operations.

[Get an API key](https://veylo.run/developers) · [Platform docs](https://veylo.run/docs) · [OpenAPI](https://veylo.run/v1/openapi.json) · [Status](https://veylo.run/system-status) · [Security](SECURITY.md)

## The 48-block example

The [Veylo profile banner](https://github.com/veylodotrun) uses gas consumption from 48 consecutive mainnet blocks. Rebuild the trace offline with the included [data](blocks.csv). No sign-in or API key required.

```sh
git clone https://github.com/veylodotrun/veylo-sdk.git
cd veylo-sdk
node horizon.mjs
```

```text
145108210 ... 145108257  |  48 blocks  |  138 transactions
▂▂▃▂▃▃▃▃▃▄▂▄▄▄▃▃█▂▂▄▂▅▃▄▃▄▂▂▂▂▂▂▂▃▃▂▅▄▂▄▃▅▂▂▃▃▄▂
Peak 145108226  |  3326650 gas
```

Run `node horizon.mjs --live` with a key scoped to `/v1/block` to fetch the peak block and compare the hash and gas total with the saved sample. This makes one read.

## Try a request before creating a key

Open [Playground](https://veylo.run/playground), choose **Edit URL or import cURL**, paste the command below and select **Load request**, then **Run**.

```sh
curl -fsS 'https://veylo.run/api/mainnet/v1/block'
```

Choose **Pin response**. After the next block, run it again to see which JSON fields changed. Saved collections stay in this browser. Playground accepts public Veylo catalog reads only. Leave out keys and headers.

To publish your own endpoint, select **Use in Builder** and review its access settings. Save the new private key and use **Test key** to send a request. The [developer dashboard](https://veylo.run/console) shows recent endpoint activity and key quotas. A private endpoint key only works for its own endpoint. Use a catalog key for the CLI example below.

## Draft an endpoint in AI Builder

Try [Network pulse](https://veylo.run/builder?mode=ai) with **Run example**. To generate your own draft, sign in, select Mainnet and enter a request like this one.

> Return the current gas price and the last four blocks. Cache for one minute.

Choose **Generate draft**. Check the field names, network, cache and any sample inputs. **Edit in Builder** opens a private draft and runs a live preview. Choose **Create private API** only when the response matches your app. Save the issued key and select **Test key**.

Generation is a signed-in website feature with a shared allowance. Keep private data and credentials out of prompts. The resulting endpoint uses the same Veylo key and request limits as a manually built API. Calling it does not generate another draft.

## First live request

Create a catalog key in [Developer API](https://veylo.run/developers) or restrict it to `/v1/mainnet/block`. Provide `VEYLO_API_KEY` through your server's secret store. For an interactive shell, enter it at a hidden prompt. Keep the key out of browser code, commits and screenshots.

```sh
export VEYLO_BASE_URL=https://veylo.run
export VEYLO_API_KEY="$(python3 -c 'import getpass; print(getpass.getpass("Veylo key: "))')"
node cli.js get /v1/mainnet/block
```

The CLI uses the hosted service by default. The clients default to `http://127.0.0.1:5173` for local development. Set `VEYLO_BASE_URL` or pass the origin explicitly for hosted requests.

### TypeScript and Node.js

From your application's directory, install the [official Node archive](https://veylo.run/v1/sdk.tgz). The package is distributed directly by Veylo.

```sh
npm install https://veylo.run/v1/sdk.tgz
npx --no-install veylo --help
```

```ts
import { Veylo } from '@veylo/chain'

const api = new Veylo({ baseURL: 'https://veylo.run' })
const { data, meta } = await api.mainnetBlock()
console.log(data.chainId, data.block, meta.remaining)
```

With a catalog or finality key, run `node finality.mjs` to compare the latest, safe and finalized heights. For paginated calls, bound the number of pages.

```js
for await (const page of api.pages('/v1/mainnet/blocks', { limit: 5 }, 2)) {
  console.table(page.data.blocks)
}
```

### Python

Copy [veylo.py](veylo.py) next to your script. The client returns a data and metadata pair.

```py
from veylo import Veylo

client = Veylo(base_url="https://veylo.run")
data, meta = client.get("/v1/mainnet/block")
print(data["chainId"], data["block"], meta["remaining"])
```

## Token alerts

Start with [a mainnet token](https://veylo.run/token?network=mainnet&value=0x5ff681b06d4d4b880faf32c870e266264adab06d) or run [alerts.mjs](alerts.mjs) from this repository. The first command prints links to the token report and supply monitor offline. The second also reads the token and its market using a catalog key with access to `/v1/token` and `/v1/market`.

```sh
node alerts.mjs
node alerts.mjs 0x5ff681b06d4d4b880faf32c870e266264adab06d --live
```

| Goal | What to check in Veylo |
| --- | --- |
| Track price or liquidity | **Price +10%**, **Price −10%** and **Liquidity −20%** calculate fixed USD thresholds from a snapshot. Review the pool and edit the threshold if needed. |
| Follow a deployer | Select **Add token to Watchlist** to track future finalized Pons v3 launches. A shared deployer can serve multiple creators. |
| Check token supply | **Supply alert** opens the monitor with the contract already selected. |

Opening a link only prepares a draft. Use **Test with recent data** in [Automation Builder](https://veylo.run/automations) to check the reading. The chart may use DEX Screener while the rule uses GeckoTerminal. After you sign in, review the settings and choose **Enable rule**. The first reading sets a baseline. A later crossing triggers the alert.

The builder also has presets for all Pons v3 launches, every 1,000 blocks, three failed API checks and two consecutive responses slower than two seconds. The last two require an [API monitor](https://veylo.run/monitors).

## Deploy from the terminal

Use a dedicated `deploy:read` key to inspect templates and preview [gas.json](gas.json). It returns the current gas price in gwei and a boolean for a threshold you can edit.

```sh
node cli.js templates
node cli.js preview gas.json
```

The next command **publishes a public API**. Switch to a `deploy:write` key and review the template before running it. Set `PROJECT_ID` to the returned ID.

```sh
node cli.js deploy gas.json
node cli.js wait "$PROJECT_ID"
node cli.js status "$PROJECT_ID"
```

Check `phase` and `failed`. For updates, preserve the quotes inside the returned ETag. Pass it to `replace`, `restart`, `stop` or `rollback` with `--etag`. Deletion requires `deploy:admin` and the exact project name. See [the CLI reference](cli.js) or run `node cli.js --help`.

## Store and update records

Use a key with write access to one [collection](https://veylo.run/builder?mode=storage). The optional idempotency key identifies one creation request. Reuse it only for a retry of that request.

```js
const collection = process.env.COLLECTION_ID
const { data: row } = await api.createRecord(collection, { block: 145108226 }, 'block-145108226')
const { data: saved } = await api.patchRecord(collection, row.id, { reviewed: true }, row.etag)
const { data: page } = await api.records(collection, { limit: 10 })
console.log(saved.version, page.total)
```

Use `record`, `replaceRecord` and `deleteRecord` for individual records. Page with `after: page.next` until `next` is null. Python uses snake_case, for example `create_record`. On HTTP 412 reload the current record and reconcile your changes.

## Verify a response

Link a signing secret to a Builder or template API in [Secrets Manager](https://veylo.run/secrets). Keep a copy on your backend. Use an endpoint access key for the actual read.

```js
const verified = new Veylo({
  baseURL: 'https://veylo.run',
  signingSecret: process.env.VEYLO_SIGNING_SECRET ?? ''
})
const result = await verified.custom(process.env.BUILDER_ID)
if (!result.meta.verified) throw Error('Expected a signed response')
```

Use `signing_secret` in Python. The clients reject missing, stale or incorrect signatures on signed data reads when verification is configured. Verification covers the timestamp, version, request path with query and raw response body. The five-minute time window allows replays within that window. Keep signing keys private. [Authentication and rotation](SECURITY.md)

## Errors and tests

Check `VeyloError.status` and `meta.requestId` in Node or `meta["request_id"]` in Python. Respect `retryAfter` or `retry_after` on 429. Check state before repeating any write whose outcome is unclear.

```sh
node --test sdk.test.mjs
python3 -B -m unittest test_veylo
```

Tests run offline with disposable fixtures. See the [changelog](CHANGELOG.md) for SDK releases and example updates.
