import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac, randomBytes } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { Veylo, VeyloError } from './index.js'
import { routes } from './routes.js'
import { alertLinks } from './alerts.mjs'

const apiKey = 'vy_' + randomBytes(32).toString('hex')
const client = new Veylo({ apiKey, baseURL: 'http://localhost' })
const id = randomBytes(12).toString('hex')

test('all catalog methods are available and keys stay out of JSON', () => {
  assert.equal(Object.keys(routes).length, 61)
  for (const op of Object.keys(routes)) assert.equal(typeof client[op], 'function')
  assert(!JSON.stringify(client).includes(apiKey))
  assert.throws(() => new Veylo({ apiKey, baseURL: 'http://untrusted.invalid' }))
})
test('catalog query encoding, redirects and quota metadata', async t => {
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url.searchParams.get('q'), 'A & B')
    assert.equal(options.redirect, 'error')
    return Response.json({ error: 'Limit reached' }, { status: 429, headers: { 'Retry-After': '14' } })
  })
  await assert.rejects(client.search({ q: 'A & B' }), e =>
    e instanceof VeyloError && e.status === 429 && e.meta.retryAfter === 14)
})
test('record creation, conditional updates and empty deletes', async t => {
  const etag = '"' + id + '-1"'
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (options.method === 'POST') assert.equal(options.headers['Idempotency-Key'], 'record-123')
    else assert.equal(options.headers['If-Match'], etag)
    return options.method === 'DELETE' ? new Response(null, { status: 204 }) : Response.json({ id, etag })
  })
  const { data } = await client.createRecord(id, { height: 5 }, 'record-123')
  await client.patchRecord(id, data.id, { height: 6 }, data.etag)
  assert.equal((await client.deleteRecord(id, data.id, data.etag)).data, null)
})
test('a body change invalidates a verified Builder response', async t => {
  const secret = randomBytes(32).toString('base64')
  const signed = new Veylo({ apiKey, signingSecret: secret, baseURL: 'http://localhost' })
  const at = String(Math.floor(Date.now()/1000))
  const raw = JSON.stringify({ chainId: 4663 })
  const content = [at, id, '/built/' + id, raw].join('\n')
  const mac = createHmac('sha256', secret).update(content).digest('hex')
  const headers = { 'X-Veylo-Timestamp': at, 'X-Veylo-Signing-Version': id, 'X-Veylo-Signature': 'sha256=' + mac }
  let body = raw
  t.mock.method(globalThis, 'fetch', async () => new Response(body, { headers }))
  assert((await signed.custom(id)).meta.verified)
  body += ' '
  await assert.rejects(signed.custom(id), /signature/)
})
test('the offline trace matches the archived sample', () => {
  const text = execFileSync(process.execPath, ['horizon.mjs'], { encoding: 'utf8' })
  assert.match(text, /48 blocks  \|  138 transactions/)
  assert.match(text, /Peak 145108226  \|  3326650 gas/)
})

const token = '0x' + 'a'.repeat(40)
const deployer = '0x' + 'b'.repeat(40)
const poolId = '0x' + 'c'.repeat(64)
const report = { chainId: 4663, address: token, launch: { token, deployer, poolId } }
const quote = { chainId: 4663, token, pair: { address: poolId, price: 2e-11, liquidity: 5000 } }

test('offline links open the selected contract and never require an API key', async () => {
  const links = await alertLinks(token)
  assert.deepEqual(Object.keys(links), ['report', 'supply'])
  for (const href of Object.values(links)) assert.equal(new URL(href).searchParams.get('value'), token)
  await assert.rejects(alertLinks('invalid'), /contract/)
})

test('two catalog reads prepare review links without enabling a rule', async t => {
  const requests = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests.push(url.pathname)
    assert.equal(options.method, 'GET')
    assert.equal(url.searchParams.get('value'), token)
    return Response.json(url.pathname === '/v1/token' ? report : quote)
  })
  const links = await alertLinks(token, client)
  assert.deepEqual(requests, ['/v1/token', '/v1/market'])
  assert(!JSON.stringify(links).includes(apiKey))
  const params = key => Object.fromEntries(new URL(links[key]).searchParams)
  assert.deepEqual(params('deployer'), { type: 'launch', creator: deployer, follow: '1' })
  assert.equal(+params('priceUp').target, 2.2e-11)
  assert.equal(+params('priceDown').target, 1.8e-11)
  assert.deepEqual(params('liquidityDown'), {
    type: 'market', pool: poolId, metric: 'reserve', direction: 'below', target: '4000'
  })
})

test('missing readings are omitted and inconsistent markets fail closed', async () => {
  const read = data => alertLinks(token, {
    token: async () => ({ data: report }), market: async () => ({ data })
  })
  const links = await read({ ...quote, pair: { address: poolId, price: null, liquidity: 0 } })
  assert.deepEqual(Object.keys(links), ['report', 'supply', 'deployer'])
  await assert.rejects(read({ ...quote, chainId: 46630 }), /network/)
  await assert.rejects(read({ ...quote, token: deployer }), /token/)
  await assert.rejects(read({ ...quote, pair: { ...quote.pair, address: deployer } }), /pool/)
})
