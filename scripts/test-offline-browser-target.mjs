import assert from 'node:assert/strict'
import { resolveLoopbackHttpUrl, resolveOfflineBrowserTargets } from './offline-browser-target.mjs'

let checks = 0
function expectSafe(input, expected) {
  const result = resolveOfflineBrowserTargets(input)
  assert.equal(result.appOrigin, expected.appOrigin)
  assert.equal(result.resourceOrigin, expected.resourceOrigin)
  assert.deepEqual([...result.allowedOrigins].sort(), [expected.appOrigin, expected.resourceOrigin].sort())
  checks += 3
}
function expectBlocked(input, message) {
  assert.throws(() => resolveOfflineBrowserTargets(input), new RegExp(message))
  checks++
}

const fixture = 'https://raw.githubusercontent.com/github/gitignore/main/Node.gitignore'
expectSafe(
  { appUrl: 'http://127.0.0.1:5174/', resourceUrl: fixture },
  { appOrigin: 'http://127.0.0.1:5174', resourceOrigin: 'https://raw.githubusercontent.com' },
)
expectSafe(
  { appUrl: 'https://localhost:8443/pasihai', resourceUrl: fixture },
  { appOrigin: 'https://localhost:8443', resourceOrigin: 'https://raw.githubusercontent.com' },
)
expectBlocked({ appUrl: 'https://example.com/', resourceUrl: fixture }, 'loopback')
expectBlocked({ appUrl: 'file:///tmp/app.html', resourceUrl: fixture }, 'loopback')
expectBlocked({ appUrl: 'http://user:pass@localhost:5174/', resourceUrl: fixture }, 'credentials')
expectBlocked({ appUrl: 'http://localhost:5174/', resourceUrl: 'http://raw.githubusercontent.com/file' }, 'HTTPS')
expectBlocked({ appUrl: 'http://localhost:5174/', resourceUrl: 'https://example.com/file' }, 'raw.githubusercontent.com')
expectBlocked({ appUrl: 'http://localhost:5174/', resourceUrl: 'https://user:pass@raw.githubusercontent.com/file' }, 'raw.githubusercontent.com')
expectBlocked({ appUrl: 'not-a-url', resourceUrl: fixture }, 'absolute loopback URL')
expectBlocked({ appUrl: 'http://localhost:5174/', resourceUrl: 'not-a-url' }, 'absolute HTTPS URL')

assert.equal(resolveLoopbackHttpUrl('http://localhost:5174/').origin, 'http://localhost:5174')
checks++
assert.throws(() => resolveLoopbackHttpUrl('https://example.com/', 'UI target'), /loopback/)
checks++
assert.throws(() => resolveLoopbackHttpUrl('http://user:pass@127.0.0.1:5174/', 'UI target'), /credentials/)
checks++

console.log(`Offline browser target safety checks passed (${checks} assertions; no browser or network used).`)
