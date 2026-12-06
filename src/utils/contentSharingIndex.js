import { localDb } from './localDatabase.js'

/**
 * PASIHAI — CONTENT SHARING INDEX
 *
 * Index of content available for sharing between devices.
 * Tracks what content is cached locally and available for sharing.
 */

export const contentSharingIndex = {
  async add(content, options = {}) {
    const now = new Date().toISOString()
    const entry = {
      contentId: content.id,
      contentType: content.type || 'post',
      cacheStatus: 'cached',
      origin: options.origin || 'self',
      expiry: options.expiry || null,
      version: options.version || this._generateVersion(content),
      accessPermissions: {
        visibility: content.visibility || 'public',
        authorId: content.authorId || content.userId || null,
        allowedGroups: options.allowedGroups || [],
      },
      metadata: {
        sizeBytes: options.sizeBytes || this._estimateSize(content),
        createdAt: now,
        lastAccessed: now,
        accessCount: 0,
      },
    }

    await localDb.open()
    const db = localDb.getDatabase()
    const tx = db.transaction('contentSharingIndex', 'readwrite')
    const store = tx.objectStore('contentSharingIndex')

    return new Promise((resolve, reject) => {
      const request = store.put(entry)
      request.onsuccess = () => resolve(entry)
      request.onerror = () => reject(request.error)
    })
  },

  async get(contentId) {
    await localDb.open()
    const db = localDb.getDatabase()
    const tx = db.transaction('contentSharingIndex', 'readonly')
    const store = tx.objectStore('contentSharingIndex')

    return new Promise((resolve, reject) => {
      const request = store.get(contentId)
      request.onsuccess = () => {
        const entry = request.result
        if (entry) {
          this._updateAccessStats(contentId)
        }
        resolve(entry || null)
      }
      request.onerror = () => reject(request.error)
    })
  },

  async remove(contentId) {
    await localDb.open()
    const db = localDb.getDatabase()
    const tx = db.transaction('contentSharingIndex', 'readwrite')
    const store = tx.objectStore('contentSharingIndex')

    return new Promise((resolve, reject) => {
      const request = store.delete(contentId)
      request.onsuccess = () => resolve()
      request.onerror = () => reject(request.error)
    })
  },

  async query(filters = {}) {
    await localDb.open()
    const db = localDb.getDatabase()
    const tx = db.transaction('contentSharingIndex', 'readonly')
    const store = tx.objectStore('contentSharingIndex')

    return new Promise((resolve, reject) => {
      const request = store.getAll()
      request.onsuccess = () => {
        let results = request.result || []
        const now = new Date()

        if (filters.contentType) {
          results = results.filter(e => e.contentType === filters.contentType)
        }
        if (filters.visibility) {
          results = results.filter(e => e.accessPermissions.visibility === filters.visibility)
        }
        if (filters.origin) {
          results = results.filter(e => e.origin === filters.origin)
        }
        if (!filters.includeExpired) {
          results = results.filter(e => {
            if (!e.expiry) return true
            return new Date(e.expiry) > now
          })
        }
        results = results.filter(e => e.cacheStatus === 'cached')
        resolve(results)
      }
      request.onerror = () => reject(request.error)
    })
  },

  async canShare(contentId, requestorId) {
    const entry = await this.get(contentId)
    if (!entry) return false
    if (entry.cacheStatus !== 'cached') return false

    if (entry.expiry && new Date(entry.expiry) < new Date()) {
      return false
    }

    const perms = entry.accessPermissions
    if (perms.visibility === 'public') return true
    if (perms.visibility === 'private') {
      return perms.authorId === requestorId || perms.allowedGroups.includes(requestorId)
    }
    if (perms.visibility === 'followers') {
      return false
    }
    return false
  },

  async getStats() {
    const all = await this.query({ includeExpired: true })
    const stats = { total: all.length, byType: {}, byOrigin: {}, totalSizeBytes: 0 }
    for (const entry of all) {
      stats.byType[entry.contentType] = (stats.byType[entry.contentType] || 0) + 1
      stats.byOrigin[entry.origin] = (stats.byOrigin[entry.origin] || 0) + 1
      stats.totalSizeBytes += entry.metadata.sizeBytes || 0
    }
    return stats
  },

  async cleanup() {
    const now = new Date()
    const all = await this.query({ includeExpired: true })
    let removed = 0
    for (const entry of all) {
      if (entry.expiry && new Date(entry.expiry) < now) {
        await this.remove(entry.contentId)
        removed++
      }
    }
    return removed
  },

  async clear() {
    await localDb.open()
    const db = localDb.getDatabase()
    const tx = db.transaction('contentSharingIndex', 'readwrite')
    const store = tx.objectStore('contentSharingIndex')
    return new Promise((resolve, reject) => {
      const request = store.clear()
      request.onsuccess = () => resolve()
      request.onerror = () => reject(request.error)
    })
  },

  _generateVersion(content) {
    const timestamp = Date.now().toString(36)
    const random = Math.random().toString(36).substring(2, 8)
    return `${timestamp}-${random}`
  },

  _estimateSize(content) {
    const text = content.text || ''
    const mediaUrl = content.mediaUrl || ''
    let size = text.length
    if (mediaUrl) size += 100
    size += 200
    return size
  },

  async _updateAccessStats(contentId) {
    try {
      await localDb.open()
      const db = localDb.getDatabase()
      const tx = db.transaction('contentSharingIndex', 'readwrite')
      const store = tx.objectStore('contentSharingIndex')
      const request = store.get(contentId)
      request.onsuccess = () => {
        const entry = request.result
        if (entry) {
          entry.metadata.lastAccessed = new Date().toISOString()
          entry.metadata.accessCount = (entry.metadata.accessCount || 0) + 1
          store.put(entry)
        }
      }
    } catch (err) {
      console.warn('[ContentSharingIndex] Failed to update access stats:', err)
    }
  }
}

export default contentSharingIndex