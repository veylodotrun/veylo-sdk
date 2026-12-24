import { Veylo } from './index.js'

const api = new Veylo({ baseURL: 'https://veylo.run' })
const { data, meta } = await api.mainnetRollupFinality()
console.table(['latest', 'safe', 'finalized'].map(state => ({
  state, height: data[state]?.height ?? 'unavailable', hash: data[state]?.hash ?? 'unavailable'
})))
console.log('Finality lag (blocks)', data.finalityLagBlocks)
console.log('Requests left this minute', meta.remaining)
