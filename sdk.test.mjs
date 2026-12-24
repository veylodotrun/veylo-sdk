import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac, randomBytes } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { Veylo, VeyloError } from './index.js'
import { routes } from './routes.js'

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
