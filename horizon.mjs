import { readFileSync } from 'node:fs'
import { Veylo } from './index.js'

const csv = readFileSync(new URL('blocks.csv', import.meta.url), 'utf8')
const blocks = csv.trim().split(/\r?\n/).slice(1).map(row => {
  const [height, , user, system, gas, hash] = row.split(',')
  return { height: Number(height), transactions: Number(user) + Number(system), gas: Number(gas), hash }
})
const peak = blocks.reduce((a, b) => a.gas > b.gas ? a : b)
const total = blocks.reduce((n, b) => n + b.transactions, 0)
const chart = blocks.map(({ gas }) => '▁▂▃▄▅▆▇█'[Math.round(7 * Math.sqrt(gas / peak.gas))]).join('')
console.log(`${blocks[0].height} ... ${blocks.at(-1).height}  |  ${blocks.length} blocks  |  ${total} transactions`)
console.log(chart)
console.log(`Peak ${peak.height}  |  ${peak.gas} gas`)

if (process.argv.includes('--live')) {
  const api = new Veylo({ baseURL: 'https://veylo.run' })
  const { data } = await api.block({ network: 'mainnet', number: peak.height })
  if (data.chainId !== 4663 || data.hash !== peak.hash || data.gas !== peak.gas) {
    throw Error('The upstream result differs from the archived sample.')
  }
  console.log('Block hash and gas total verified.')
}
