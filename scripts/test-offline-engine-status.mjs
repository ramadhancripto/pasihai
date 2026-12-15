import assert from 'node:assert/strict'
import { OfflineEngine } from '../src/utils/offlineEngine.js'

const engine = new OfflineEngine()
const initial = await engine.getStatus()
assert.equal(initial.sync, null)
assert.equal(initial.relay, null)
assert.equal(initial.routing, null)

engine.components.sync = { getStatus: async () => ({ isOnline: true }) }
engine.components.relay = { getStats: () => ({ queued: 0 }) }
engine.components.routing = { getStats: async () => ({ transports: 3 }) }
const status = await engine.getStatus()
assert.deepEqual(status.sync, { isOnline: true })
assert.deepEqual(status.relay, { queued: 0 })
assert.deepEqual(status.routing, { transports: 3 })
assert.equal(status.components.sync, true)
console.log('Offline engine status passes async component values and tolerates pre-init state.')
