import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const outbox = readFileSync(join(root, 'src/utils/outboxManager.js'), 'utf8')
const sync = readFileSync(join(root, 'src/utils/syncEngine.js'), 'utf8')
const queueStart = outbox.indexOf('  async getQueue(options = {}) {')
const queueEnd = outbox.indexOf('\n  /*', queueStart)
const processStart = sync.indexOf('  async processQueue() {')
const processEnd = sync.indexOf('\n  /**', processStart)
assert.notEqual(queueStart, -1)
assert.notEqual(queueEnd, -1)
assert.notEqual(processStart, -1)
assert.notEqual(processEnd, -1)
const queue = outbox.slice(queueStart, queueEnd)
const processQueue = sync.slice(processStart, processEnd)
assert.match(queue, /b\.priority - a\.priority[\s\S]*?createdAt/, 'outbox defines priority then age ordering')
assert.match(processQueue, /const actions = await outboxManager\.getQueue\(\{ ownerId \}\)/, 'sync consumes authoritative queue order')
assert.doesNotMatch(processQueue, /\.sort\(\(a, b\) => a\.createdAt/, 'sync must not override priority with age-only sorting')
console.log('Sync priority ordering contract passed (3 source checks; no backend request).')
