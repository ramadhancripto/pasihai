import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { resolveOfflineBrowserTargets } from './offline-browser-target.mjs'

const appUrl = process.env.PASIHAI_OFFLINE_TEST_APP_URL || 'http://127.0.0.1:5174/'
const resourceUrl = process.env.PASIHAI_OFFLINE_TEST_RESOURCE_URL
  || 'https://raw.githubusercontent.com/github/gitignore/main/Node.gitignore'
let targets
try {
  targets = resolveOfflineBrowserTargets({ appUrl, resourceUrl })
} catch (error) {
  console.error(`BLOCKED: ${error.message}`)
  process.exit(2)
}
const { allowedOrigins } = targets
const { chromium } = await import('playwright')
const survivorId = `browser-offline-survivor-${Date.now()}`
const deletionId = `browser-offline-delete-${Date.now()}`
const profilePath = await mkdtemp(path.join(os.tmpdir(), 'pasihai-offline-browser-'))
const chromiumPath = chromium.executablePath()
const launchOptions = {
  headless: true,
  executablePath: chromiumPath,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
  ignoreHTTPSErrors: false,
}
let context
const results = []

async function startFreshBrowser() {
  return chromium.launchPersistentContext(profilePath, launchOptions)
}

async function loadAppPage(browserContext) {
  const page = await browserContext.newPage()
  page.setDefaultTimeout(30_000)
  const response = await page.goto(appUrl, { waitUntil: 'domcontentloaded' })
  assert.ok(response?.ok(), `PasiHai dev page must load (HTTP ${response?.status()})`)
  await page.evaluate(async () => {
    const { offlineResourceRepository } = await import('/src/data/repositories/offlineResourceRepository.js')
    Object.defineProperty(window, '__offlineResourceRepositoryTest', { configurable: true, value: offlineResourceRepository })
  })
  return page
}

async function readStoredRecord(page, id) {
  return page.evaluate(async (resourceId) => {
    const repository = window.__offlineResourceRepositoryTest
    if (repository) return repository.getDownloaded(resourceId)
    const request = indexedDB.open('pasihai')
    const db = await new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    try {
      const transaction = db.transaction('offlineResources', 'readonly')
      const value = await new Promise((resolve, reject) => {
        const get = transaction.objectStore('offlineResources').get(resourceId)
        get.onsuccess = () => resolve(get.result || null)
        get.onerror = () => reject(get.error)
      })
      return value || null
    } finally {
      db.close()
    }
  }, id)
}

try {
  context = await startFreshBrowser()
  // Keep the browser test isolated from hosted APIs even if a dev server was
  // accidentally started in live mode. Only the loopback app and public fixture
  // origin are allowed; this test never needs Supabase or other external APIs.
  await context.route('**/*', (route) => {
    let requestOrigin
    try { requestOrigin = new URL(route.request().url()).origin } catch {
      return route.abort('blockedbyclient')
    }
    return allowedOrigins.has(requestOrigin) ? route.continue() : route.abort('blockedbyclient')
  })
  let page = await loadAppPage(context)
  const initialAvailability = await page.evaluate(() => window.__offlineResourceRepositoryTest.getAvailability())
  assert.equal(initialAvailability.state, 'available', 'real Chromium IndexedDB is available')
  results.push({
    check: 'actual Chromium IndexedDB and storage estimate',
    state: initialAvailability.state,
    quotaBytes: initialAvailability.quotaBytes,
    usageBytes: initialAvailability.usageBytes,
    persistentPermissionBeforeDownload: initialAvailability.persistent,
  })

  // Simulate a connection interruption at the browser network boundary.
  // This is a real browser fetch request whose transport is aborted before a response body completes.
  await page.route(resourceUrl, (route) => route.abort('connectionreset'), { times: 1 })
  const interrupted = await page.evaluate(async ({ id, url }) => {
    try {
      await window.__offlineResourceRepositoryTest.download({ id, url, label: 'Node.gitignore', kind: 'document' })
      return { ok: true }
    } catch (error) {
      return { ok: false, name: error?.name || 'Error', code: error?.code || null }
    }
  }, { id: deletionId, url: resourceUrl })
  assert.equal(interrupted.ok, false, 'an aborted network request must not be reported as saved')
  assert.equal(await readStoredRecord(page, deletionId), null, 'an interrupted request leaves no IndexedDB record')
  await page.unroute(resourceUrl)
  results.push({ check: 'browser network interruption leaves no partial record', errorName: interrupted.name, code: interrupted.code })

  // Exercise the real repository quota guard in Chromium after a real fetch,
  // while overriding only the estimate API to deterministically represent a full quota.
  const quotaAttempt = await page.evaluate(async ({ id, url }) => {
    const hadOwnStorage = Object.prototype.hasOwnProperty.call(navigator, 'storage')
    const priorOwnStorage = Object.getOwnPropertyDescriptor(navigator, 'storage')
    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: { estimate: async () => ({ quota: 1, usage: 1 }), persisted: async () => false, persist: async () => false },
    })
    try {
      await window.__offlineResourceRepositoryTest.download({ id, url, label: 'Node.gitignore', kind: 'document' })
      return { ok: true }
    } catch (error) {
      return { ok: false, name: error?.name || 'Error', code: error?.code || null }
    } finally {
      if (hadOwnStorage) Object.defineProperty(navigator, 'storage', priorOwnStorage)
      else delete navigator.storage
    }
  }, { id: deletionId, url: resourceUrl })
  assert.equal(quotaAttempt.ok, false)
  assert.equal(quotaAttempt.code, 'OFFLINE_RESOURCE_STORAGE_QUOTA')
  assert.equal(await readStoredRecord(page, deletionId), null, 'quota rejection leaves no record')
  results.push({ check: 'Chromium quota guard', code: quotaAttempt.code, note: 'navigator.storage.estimate was deliberately overridden for this branch test; this is not physical quota exhaustion' })

  const downloaded = await page.evaluate(async ({ id, url }) => {
    const result = await window.__offlineResourceRepositoryTest.download({
      id, url, label: 'Node.gitignore', kind: 'document', serverSaved: false,
    })
    const stored = await window.__offlineResourceRepositoryTest.getDownloaded(id)
    const text = await stored.blob.text()
    return {
      metadata: {
        downloaded: result.downloaded,
        origin: result.origin,
        sizeBytes: result.sizeBytes,
        mimeType: result.mimeType,
        persistentStorageGranted: result.persistentStorageGranted,
        serverBookmarkCreated: result.serverBookmarkCreated,
      },
      text,
    }
  }, { id: survivorId, url: resourceUrl })
  assert.equal(downloaded.metadata.downloaded, true)
  assert.equal(downloaded.metadata.origin, 'device')
  assert.equal(downloaded.metadata.serverBookmarkCreated, false)
  assert.ok(downloaded.metadata.sizeBytes > 1000, 'downloaded bytes came from the actual public resource')
  assert.match(downloaded.text, /^# Logs/m, 'downloaded text bytes are readable')
  assert.equal(downloaded.metadata.sizeBytes, Buffer.byteLength(downloaded.text))
  results.push({ check: 'real public network download saved to Chromium IndexedDB', ...downloaded.metadata })

  // Verify repository deletion on a separate, real downloaded record.
  await page.evaluate(async ({ id, url }) => {
    await window.__offlineResourceRepositoryTest.download({ id, url, label: 'Node.gitignore', kind: 'document' })
  }, { id: deletionId, url: resourceUrl })
  const removed = await page.evaluate(async (id) => {
    const result = await window.__offlineResourceRepositoryTest.removeDownloaded(id)
    const after = await window.__offlineResourceRepositoryTest.getDownloaded(id)
    return { result, remains: !!after }
  }, deletionId)
  assert.equal(removed.result.removed, true)
  assert.equal(removed.remains, false)
  results.push({ check: 'download deletion through repository', removed: removed.result.removed, remains: removed.remains })

  // Closing the persistent context exits Chromium. Reopen the exact same isolated profile.
  await context.close()
  context = null
  context = await startFreshBrowser()
  page = await loadAppPage(context)
  const afterRestart = await page.evaluate(async (id) => {
    const resource = await window.__offlineResourceRepositoryTest.getDownloaded(id)
    return resource && {
      bytes: resource.sizeBytes,
      text: await resource.blob.text(),
      savedAt: resource.savedAt,
      origin: resource.origin,
    }
  }, survivorId)
  assert.ok(afterRestart, 'record remains after closing and restarting the browser process')
  assert.equal(afterRestart.text, downloaded.text, 'saved content is byte-for-byte readable after restart')
  results.push({ check: 'browser restart persistence', bytes: afterRestart.bytes, exactTextRecovered: afterRestart.text === downloaded.text })

  // Disconnect Chromium's network, retrieve the persisted Blob, and navigate to its
  // blob: URL. The rendered plain-text document must still open without any network access.
  await context.setOffline(true)
  const openedOffline = await page.evaluate(async (id) => {
    if (navigator.onLine) throw new Error('Chromium did not enter offline mode')
    const resource = await window.__offlineResourceRepositoryTest.getDownloaded(id)
    if (!resource?.blob) throw new Error('Persisted resource Blob is missing')
    const text = await resource.blob.text()
    const objectUrl = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
    return { online: navigator.onLine, text, objectUrl }
  }, survivorId)
  assert.equal(openedOffline.online, false)
  await page.goto(openedOffline.objectUrl, { waitUntil: 'domcontentloaded' })
  const visibleText = await page.locator('body').innerText()
  assert.equal(visibleText, openedOffline.text, 'the saved file opens and renders from IndexedDB while offline')
  assert.match(visibleText, /^# Logs/m)
  results.push({ check: 'file opened from IndexedDB Blob while Chromium network is disabled', online: false, renderedTextMatches: visibleText === openedOffline.text })

  console.log(`REAL BROWSER OFFLINE TEST PASSED (${results.length} checks)`)
  for (const result of results) console.log(JSON.stringify(result))
} finally {
  if (context) await context.close().catch(() => {})
  await rm(profilePath, { recursive: true, force: true })
}
