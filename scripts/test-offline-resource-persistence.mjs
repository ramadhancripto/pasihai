import assert from 'node:assert/strict'
import 'fake-indexeddb/auto'
import { localDb } from '../src/utils/localDatabase.js'
import { MAX_OFFLINE_RESOURCE_BYTES, offlineResourceRepository } from '../src/data/repositories/offlineResourceRepository.js'
import { systemService } from '../src/services/systemService.js'
import { spacesService } from '../src/services/spacesService.js'

const originalFetch = globalThis.fetch
const idbDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB')
const navigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
const fetchUrl = 'https://cdn.example.test/resources/guide.pdf'
Object.defineProperty(globalThis, 'navigator', {
  configurable: true,
  value: { storage: {
    estimate: async () => ({ quota: 10_000_000, usage: 1_000 }),
    persisted: async () => false,
    persist: async () => false,
  } },
})
const resource = { id: 'o3', label: 'Mwongozo.pdf', kind: 'document', url: fetchUrl, serverSaved: true }

try {
  await localDb.destroy()
  let attempts = 0
  globalThis.fetch = async (url, options) => {
    attempts += 1
    assert.equal(url, fetchUrl)
    assert.equal(options.credentials, 'omit', 'download does not forward account cookies to the CDN')
    if (attempts === 1) return new Response('temporary outage', { status: 503 })
    return new Response(new Blob(['persistent document bytes'], { type: 'application/pdf' }), {
      status: 200,
      headers: { 'content-type': 'application/pdf' },
    })
  }

  const availability = await offlineResourceRepository.getAvailability()
  assert.equal(availability.state, 'available', 'IndexedDB device storage is available')

  await assert.rejects(
    () => spacesService.saveResource(resource),
    (error) => error.code === 'OFFLINE_RESOURCE_FETCH_FAILED',
    'network failure is surfaced for retry',
  )
  assert.deepEqual(await offlineResourceRepository.listDownloaded(), [], 'failed fetch leaves no false saved record')

  const saved = await spacesService.saveResource(resource)
  assert.equal(saved.downloaded, true)
  assert.equal(saved.origin, 'device')
  assert.equal(saved.serverBookmarkCreated, false, 'device download does not create a server bookmark')
  assert.equal(saved.sourceServerSaved, true, 'existing server-bookmark state is recorded separately')
  assert.equal(saved.sizeBytes, Buffer.byteLength('persistent document bytes'))

  const listed = await offlineResourceRepository.listDownloaded()
  assert.equal(listed.length, 1)
  assert.equal(listed[0].id, resource.id)
  assert.equal(listed[0].downloaded, true)
  assert.equal('blob' in listed[0], false, 'listing returns metadata, not the file payload')
  const serviceView = await systemService.getSaveOffline()
  assert.equal(serviceView.downloads[0].id, resource.id, 'system service retrieves the actual local download')
  assert.equal(serviceView.downloads[0].serverBookmarkCreated, false)
  const spaceView = await spacesService.getSpace('community', 'darTechHub')
  assert.equal(spaceView.resources.find((item) => item.id === resource.id)?.downloaded, true, 'Spaces resource row reflects the IndexedDB download')

  localDb.close() // Simulate the app process closing, then reopen the same IndexedDB database.
  const recovered = await offlineResourceRepository.getDownloaded(resource.id)
  assert.equal(recovered?.downloaded, true, 'record survives a database close/reopen')
  assert.equal(recovered?.serverBookmarkCreated, false)
  assert.equal(await recovered.blob.text(), 'persistent document bytes', 'the actual file bytes survive restart')

  const removed = await systemService.removeOffline(resource.id)
  assert.equal(removed.removed, true, 'system service removes the device download')
  assert.equal(removed.downloads.some((item) => item.id === resource.id), false)
  assert.equal(await offlineResourceRepository.getDownloaded(resource.id), null, 'removed download is no longer retrievable')
  assert.deepEqual(await offlineResourceRepository.listDownloaded(), [])

  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { storage: {
      estimate: async () => ({ quota: 10, usage: 9 }),
      persisted: async () => false,
      persist: async () => false,
    } },
  })
  globalThis.fetch = async () => new Response(new Blob(['not enough space'], { type: 'application/pdf' }), {
    status: 200,
    headers: { 'content-type': 'application/pdf' },
  })
  await assert.rejects(
    () => offlineResourceRepository.download({ id: 'quota-full', url: fetchUrl }),
    (error) => error.code === 'OFFLINE_RESOURCE_STORAGE_QUOTA',
    'known insufficient storage is surfaced without persisting partial metadata',
  )
  assert.equal(await offlineResourceRepository.getDownloaded('quota-full'), null)

  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { storage: {
      estimate: async () => ({ quota: 10_000_000, usage: 1_000 }),
      persisted: async () => false,
      persist: async () => false,
    } },
  })
  globalThis.fetch = async () => new Response('ignored', { status: 200, headers: { 'content-length': String(MAX_OFFLINE_RESOURCE_BYTES + 1) } })
  await assert.rejects(
    () => offlineResourceRepository.download({ id: 'too-large', url: fetchUrl }),
    (error) => error.code === 'OFFLINE_RESOURCE_TOO_LARGE',
    'size cap is checked before storing a large response',
  )
  assert.equal(await offlineResourceRepository.getDownloaded('too-large'), null)

  globalThis.fetch = async () => new Response('<script>bad()</script>', { status: 200, headers: { 'content-type': 'text/html' } })
  await assert.rejects(
    () => offlineResourceRepository.download({ id: 'active-html', url: fetchUrl }),
    (error) => error.code === 'OFFLINE_RESOURCE_TYPE_UNSAFE',
    'active HTML is refused',
  )
  assert.equal(await offlineResourceRepository.getDownloaded('active-html'), null)

  await assert.rejects(
    () => offlineResourceRepository.download({ id: 'no-url', label: 'No source' }),
    (error) => error.code === 'OFFLINE_RESOURCE_SOURCE_MISSING',
    'metadata without a file URL cannot be reported as a download',
  )
  await assert.rejects(
    () => offlineResourceRepository.download({ id: 'unsafe-http', url: 'http://example.test/resource.pdf' }),
    (error) => error.code === 'OFFLINE_RESOURCE_SOURCE_UNSAFE',
    'insecure cross-origin URLs are refused',
  )

  localDb.close()
  delete globalThis.indexedDB
  let storageFailureFetchCalls = 0
  globalThis.fetch = async () => { storageFailureFetchCalls += 1; return new Response('must not fetch') }
  const noStorage = await offlineResourceRepository.getAvailability()
  assert.equal(noStorage.state, 'unavailable', 'missing IndexedDB is explicit')
  await assert.rejects(
    () => offlineResourceRepository.download(resource),
    (error) => error.code === 'OFFLINE_RESOURCE_STORAGE_UNAVAILABLE',
    'storage failure is surfaced and does not issue a network request',
  )
  assert.equal(storageFailureFetchCalls, 0)

  console.log('Offline resource persistence suite passed (IndexedDB reopen, blob recovery, retry, removal, limits, safety, and unavailable storage).')
} finally {
  globalThis.fetch = originalFetch
  localDb.close()
  if (idbDescriptor) Object.defineProperty(globalThis, 'indexedDB', idbDescriptor)
  if (navigatorDescriptor) Object.defineProperty(globalThis, 'navigator', navigatorDescriptor)
  else delete globalThis.navigator
}
