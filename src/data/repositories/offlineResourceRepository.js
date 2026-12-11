import { localDb, offlineResources } from '../../utils/localDatabase.js'

export const MAX_OFFLINE_RESOURCE_BYTES = 100 * 1024 * 1024

const ACTIVE_CONTENT_TYPES = new Set([
  'text/html',
  'application/xhtml+xml',
  'application/javascript',
  'text/javascript',
  'image/svg+xml',
])

function featureError(message, code = 'OFFLINE_RESOURCE_ERROR') {
  const error = new Error(message)
  error.code = code
  return error
}

function safeUrl(raw) {
  let url
  try {
    url = new URL(raw)
  } catch {
    throw featureError('Kiungo halisi cha faili hakipo au si sahihi.', 'OFFLINE_RESOURCE_SOURCE_MISSING')
  }
  const appOrigin = typeof location !== 'undefined' ? location.origin : null
  const secure = url.protocol === 'https:' || (url.protocol === 'http:' && url.origin === appOrigin)
  if (!secure || url.username || url.password) {
    throw featureError('Chanzo hiki hakiwezi kupakuliwa kwa usalama.', 'OFFLINE_RESOURCE_SOURCE_UNSAFE')
  }
  return url.href
}

function safeFileName(value, fallback) {
  const cleaned = String(value || fallback)
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
    .trim()
    .slice(0, 180)
  return cleaned || fallback
}

async function persistentStorageGranted() {
  try {
    return !!(await globalThis.navigator?.storage?.persisted?.())
  } catch {
    return false
  }
}

async function requestPersistentStorage() {
  const storageApi = globalThis.navigator?.storage
  if (!storageApi) return false
  try {
    if (await persistentStorageGranted()) return true
    if (typeof storageApi.persist === 'function') return !!(await storageApi.persist())
  } catch {
    // Browser-managed IndexedDB is still durable across ordinary app restarts;
    // do not report persistent-storage permission as granted.
  }
  return false
}

function assertEstimatedCapacity(requiredBytes, availability) {
  if (!Number.isFinite(requiredBytes) || requiredBytes <= 0) return
  if (!Number.isFinite(availability.quotaBytes) || !Number.isFinite(availability.usageBytes)) return
  if (availability.quotaBytes - availability.usageBytes < requiredBytes) {
    throw featureError('Nafasi ya hifadhi ya kifaa haitoshi kwa faili hili.', 'OFFLINE_RESOURCE_STORAGE_QUOTA')
  }
}

async function readAvailability() {
  if (typeof indexedDB === 'undefined') {
    return { state: 'unavailable', reason: 'IndexedDB haipatikani kwenye kifaa hiki.', persistent: false }
  }
  try {
    await localDb.open()
    const persistent = await persistentStorageGranted()
    let estimate = null
    try {
      estimate = await globalThis.navigator?.storage?.estimate?.()
    } catch {
      estimate = null
    }
    return {
      state: 'available',
      storage: 'IndexedDB',
      persistent,
      quotaBytes: Number.isFinite(estimate?.quota) ? estimate.quota : null,
      usageBytes: Number.isFinite(estimate?.usage) ? estimate.usage : null,
    }
  } catch (error) {
    return { state: 'unavailable', reason: error?.message || 'Hifadhi ya kifaa haipatikani.', persistent: false }
  }
}

export const offlineResourceRepository = {
  async getAvailability() {
    return readAvailability()
  },

  async listDownloaded() {
    const records = await offlineResources.getAll()
    return records
      .sort((a, b) => String(b.savedAt).localeCompare(String(a.savedAt)))
      .map(({ blob, ...metadata }) => ({ ...metadata, downloaded: true, origin: 'device', serverBookmarkCreated: false }))
  },

  async getDownloaded(id) {
    const record = await offlineResources.get(id)
    if (!record) return null
    const { blob, ...metadata } = record
    return { ...metadata, blob, downloaded: true, origin: 'device', serverBookmarkCreated: false }
  },

  async download(resource) {
    if (!resource || typeof resource !== 'object' || !String(resource.id || '').trim()) {
      throw featureError('Rasilimali haina kitambulisho halali.', 'OFFLINE_RESOURCE_ID_MISSING')
    }
    const id = String(resource.id).trim()
    const url = safeUrl(resource.url || resource.downloadUrl || resource.mediaUrl)
    const availability = await readAvailability()
    if (availability.state !== 'available') {
      throw featureError(availability.reason || 'Hifadhi ya kifaa haipatikani.', 'OFFLINE_RESOURCE_STORAGE_UNAVAILABLE')
    }
    const response = await fetch(url, { method: 'GET', credentials: 'omit', cache: 'no-store' })
    if (response.url) safeUrl(response.url)
    if (!response.ok) {
      throw featureError(`Faili halikupakuliwa (HTTP ${response.status}). Jaribu tena ukiwa na mtandao.`, 'OFFLINE_RESOURCE_FETCH_FAILED')
    }
    const advertisedLength = Number(response.headers?.get?.('content-length'))
    if (Number.isFinite(advertisedLength) && advertisedLength > MAX_OFFLINE_RESOURCE_BYTES) {
      throw featureError('Faili limezidi kikomo cha 100 MiB kwa hifadhi ya offline.', 'OFFLINE_RESOURCE_TOO_LARGE')
    }
    const blob = await response.blob()
    if (!blob.size) throw featureError('Faili lililopakuliwa halina maudhui.', 'OFFLINE_RESOURCE_EMPTY')
    if (blob.size > MAX_OFFLINE_RESOURCE_BYTES) {
      throw featureError('Faili limezidi kikomo cha 100 MiB kwa hifadhi ya offline.', 'OFFLINE_RESOURCE_TOO_LARGE')
    }
    const mimeType = (response.headers?.get?.('content-type') || blob.type || resource.mimeType || 'application/octet-stream')
      .split(';', 1)[0]
      .trim()
      .toLowerCase()
    if (ACTIVE_CONTENT_TYPES.has(mimeType)) {
      throw featureError('Aina hii ya faili haihifadhiwi offline kwa usalama.', 'OFFLINE_RESOURCE_TYPE_UNSAFE')
    }
    assertEstimatedCapacity(blob.size, availability)

    const durableStorageGranted = await requestPersistentStorage()
    const savedAt = new Date().toISOString()
    const record = {
      id,
      label: safeFileName(resource.fileName || resource.label || resource.name, id),
      kind: resource.kind || resource.type || 'resource',
      meta: resource.meta || `${(blob.size / (1024 * 1024)).toFixed(1)} MiB · imepakuliwa kwenye kifaa hiki`,
      mimeType,
      sizeBytes: blob.size,
      savedAt,
      storage: 'IndexedDB',
      persistentStorageGranted: durableStorageGranted,
      downloaded: true,
      origin: 'device',
      sourceServerSaved: resource.serverSaved === true,
      serverBookmarkCreated: false,
      blob,
    }
    await offlineResources.put(record)
    const { blob: _blob, ...metadata } = record
    return { ...metadata, downloaded: true, origin: 'device', serverBookmarkCreated: false }
  },

  async removeDownloaded(id) {
    const existing = await offlineResources.get(id)
    if (!existing) return { removed: false, id }
    await offlineResources.delete(id)
    return { removed: true, id }
  },
}
