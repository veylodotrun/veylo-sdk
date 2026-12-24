import { pathToFileURL } from 'node:url'
import { Veylo } from './index.js'

const origin = 'https://veylo.run'
const example = '0x5ff681b06d4d4b880faf32c870e266264adab06d'
const isAddress = value => /^0x[0-9a-f]{40}$/i.test(value) && !/^0x0{40}$/i.test(value)
const link = (route, fields) => origin + route + '?' + new URLSearchParams(fields)

// Prepare links only. No workspace writes or credentials in the output.
export async function alertLinks(address = example, api) {
  if (!isAddress(address)) throw Error('Expected a mainnet token contract.')
  const value = address.toLowerCase()
  const token = { network: 'mainnet', value }
  const links = {
    report: link('/token', token),
    supply: link('/monitors', { template: 'token-api', ...token, rule: 'changed' })
  }
  if (!api) return links

  const { data: info } = await api.token(token)
  if (info.chainId !== 4663 || info.address?.toLowerCase() !== value) {
    throw Error('Unexpected network or token in the report.')
  }
  const launch = info.launch
  if (launch && launch.token?.toLowerCase() !== value) throw Error('Unexpected launch token.')
  if (isAddress(launch?.deployer)) {
    links.deployer = link('/automations', { type: 'launch', creator: launch.deployer, follow: '1' })
  }

  const { data: quote } = await api.market({ value, days: 1 })
  if (quote.chainId !== 4663 || quote.token?.toLowerCase() !== value) {
    throw Error('Unexpected network or token in the quote.')
  }
  const pair = quote.pair
  if (!pair) return links
  const pool = pair.address?.toLowerCase()
  if (!/^0x(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(pool) ||
      (launch?.poolId && pool !== launch.poolId.toLowerCase())) {
    throw Error('Check the pool in Token Intelligence.')
  }

  function add(name, metric, reading, factor) {
    if (!Number.isFinite(reading) || reading <= 0) return
    const target = Number((reading * factor).toPrecision(8))
    const direction = factor > 1 ? 'above' : 'below'
    if (!(target > 0 && target < 1e30)) return
    if (direction === 'above' ? target <= reading : target >= reading) return
    links[name] = link('/automations', { type: 'market', pool, metric, direction, target })
  }
  add('priceUp', 'price', pair.price, 1.1)
  add('priceDown', 'price', pair.price, 0.9)
  add('liquidityDown', 'reserve', pair.liquidity, 0.8)
  return links
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const args = process.argv.slice(2)
    const positional = args.filter(x => x !== '--live')
    if (positional.length > 1) throw Error('Usage: node alerts.mjs [token] [--live]')
    const api = args.includes('--live') ? new Veylo({ baseURL: origin }) : undefined
    const links = await alertLinks(positional[0], api)
    for (const [label, href] of Object.entries(links)) console.log(label, href)
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
