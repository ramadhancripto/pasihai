// ══════════════════════════════════════════════════════════════
// PASIHAI — LOCAL DATABASE (IndexedDB)
//
// Database ya ndani kwa kuhifadhi data locally (offline-first).
// Inatumia IndexedDB API moja kwa moja (hakuna dependencies).
//
// SCHEMA:
//   posts        - machapisho yaliyohifadhiwa (cache + offline)
//   comments     - maoni yaliyohifadhiwa
//   messages     - ujumbe wa chat (cache + outbox)
//   profiles     - wasifu wa watumiaji (cache)
//   outbox       - vitendo vinavyosubiri kusynchronize
//   metadata     - last sync timestamp, version, n.k.
//
// MATUMIZI:
//   import { localDb } from '../utils/localDatabase.js'
//   await localDb.open()
//   await localDb.posts.put({ id: '1', text: 'Hello' })
//   const posts = await localDb.posts.getAll()
// ══════════════════════════════════════════════════════════════

/* ══════════════════════════════════════════════════════════════
 * USER SCOPING (audit P1-C2 — CRITICAL)
 *
 * Before: every account on a device shared ONE IndexedDB database named
 * `pasihai`. Nothing was ever cleared on sign-out. On a shared phone or
 * browser profile, user B could read user A's cached posts, messages,
 * profiles and unsent outbox items simply by logging in.
 *
 * Now: the database name is derived from the signed-in user id —
 *   `pasihai:<userId>`  → one isolated database per account
 *   `pasihai:device`    → signed-out / pre-auth scope (no user data)
 *
 * `localDb.setUser(userId)` is called by AuthContext whenever the session
 * identity changes; it switches the active database and closes the previous
 * one. `localDb.clearCurrentUserData()` wipes the departed user's cache on
 * sign-out so nothing survives on a shared device.
 *
 * The legacy unscoped database (`pasihai`) is deleted the first time a user
 * scope is established: its contents cannot be attributed to any account and
 * keeping it would preserve exactly the cross-account leak this fixes.
 * Everything in it is a cache of server data, so nothing authoritative is lost.
 * ══════════════════════════════════════════════════════════════ */

const DB_NAME_PREFIX = 'pasihai'
const LEGACY_DB_NAME = 'pasihai'
const DB_VERSION = 4 // v4: distribution manifests, chunks, transfer jobs

let userScope = null // null → device scope (signed out)

function dbNameFor(scope) {
  return scope ? `${DB_NAME_PREFIX}:${scope}` : `${DB_NAME_PREFIX}:device`
}

/* ── Database instance ─────────────────────────────────────── */
let db = null
let isOpen = false

/* ── Schema definition ─────────────────────────────────────── */
const SCHEMA = {
  posts: {
    keyPath: 'id',
    indexes: [
      { name: 'authorId', keyPath: 'authorId' },
      { name: 'createdAt', keyPath: 'createdAt' },
      { name: 'kind', keyPath: 'kind' },
    ],
  },
  comments: {
    keyPath: 'id',
    indexes: [
      { name: 'postId', keyPath: 'postId' },
      { name: 'authorId', keyPath: 'authorId' },
      { name: 'createdAt', keyPath: 'createdAt' },
    ],
  },
  messages: {
    keyPath: 'id',
    indexes: [
      { name: 'conversationId', keyPath: 'conversationId' },
      { name: 'senderId', keyPath: 'senderId' },
      { name: 'createdAt', keyPath: 'createdAt' },
    ],
  },
  profiles: {
    keyPath: 'id',
    indexes: [
      { name: 'username', keyPath: 'username' },
    ],
  },
  outbox: {
    keyPath: 'id',
    indexes: [
      { name: 'type', keyPath: 'type' },
      { name: 'status', keyPath: 'status' },
      { name: 'createdAt', keyPath: 'createdAt' },
      { name: 'priority', keyPath: 'priority' },
      { name: 'idempotencyKey', keyPath: 'idempotencyKey', unique: true },
    ],
  },
  contentSharingIndex: {
    keyPath: 'contentId',
    indexes: [
      { name: 'contentType', keyPath: 'contentType' },
      { name: 'origin', keyPath: 'origin' },
      { name: 'visibility', keyPath: 'accessPermissions.visibility' },
      { name: 'expiry', keyPath: 'expiry' },
    ],
  },
  contentManifests: {
    keyPath: 'contentId',
    indexes: [
      { name: 'sha256', keyPath: 'sha256' },
      { name: 'visibility', keyPath: 'visibility' },
      { name: 'complete', keyPath: 'complete' },
    ],
  },
  contentChunks: {
    keyPath: 'id',
    indexes: [
      { name: 'contentId', keyPath: 'contentId' },
    ],
  },
  transferJobs: {
    keyPath: 'id',
    indexes: [
      { name: 'contentId', keyPath: 'contentId' },
      { name: 'status', keyPath: 'status' },
    ],
  },
  metadata: {
    keyPath: 'key',
    indexes: [],
  },
}

/**
 * Futa database kwa jina, bila kosa ikiwa haipo.
 * @param {string} name
 * @returns {Promise<void>}
 */
function deleteDatabaseIfExists(name) {
  if (typeof indexedDB === 'undefined') return Promise.resolve()
  return new Promise((resolve) => {
    let request
    try {
      request = indexedDB.deleteDatabase(name)
    } catch {
      resolve()
      return
    }
    request.onsuccess = () => resolve()
    request.onerror = () => resolve() // hakuna kitu cha kufanya — si data ya maana
    request.onblocked = () => resolve()
  })
}

/* ── Database wrapper ──────────────────────────────────────── */
export const localDb = {
  /**
   * Fungua database na uunde tables/indexes.
   * @returns {Promise<void>}
   */
  async open() {
    if (isOpen && db) return
    
    if (typeof indexedDB === 'undefined') {
      throw new Error('[LocalDB] IndexedDB haipatikani (SSR au privacy mode)')
    }
    
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(dbNameFor(userScope), DB_VERSION)
      
      request.onerror = () => {
        console.error('[LocalDB] Imeshindwa kufungua database:', request.error)
        reject(request.error)
      }
      
      request.onsuccess = () => {
        db = request.result
        isOpen = true
        resolve()
      }
      
      request.onupgradeneeded = (event) => {
        const database = event.target.result
        const oldVersion = event.oldVersion
        const newVersion = event.newVersion
        
        console.log(`[LocalDB] Upgrading from v${oldVersion} to v${newVersion}`)
        
        // Unda au sasisha kila table
        for (const [storeName, config] of Object.entries(SCHEMA)) {
          let store
          
          if (!database.objectStoreNames.contains(storeName)) {
            // Unda table mpya
            store = database.createObjectStore(storeName, {
              keyPath: config.keyPath,
            })
          } else {
            // Tumia table iliyopo
            const tx = event.target.transaction
            store = tx.objectStore(storeName)
          }
          
          // Unda indexes (ondoa zilizopo kwanza ikiwa zinahitajika)
          for (const index of config.indexes) {
            const indexExists = store.indexNames.contains(index.name)
            
            if (!indexExists) {
              store.createIndex(index.name, index.keyPath, {
                unique: index.unique || false,
              })
            }
          }
        }
      }
    })
  },
  
  /**
   * Funga database.
   */
  close() {
    if (db) {
      db.close()
      db = null
      isOpen = false
    }
  },
  
  /**
   * Futa database yote (kwa testing au reset).
   * @returns {Promise<void>}
   */
  async destroy() {
    this.close()
    
    return new Promise((resolve, reject) => {
      const request = indexedDB.deleteDatabase(dbNameFor(userScope))
      request.onerror = () => reject(request.error)
      request.onsuccess = () => resolve()
    })
  },

  /* ── User scoping ────────────────────────────────────────── */

  /**
   * Badilisha scope ya database kwenda ya mtumiaji aliyepo.
   * Huitwa na AuthContext kila session inapobadilika.
   * @param {string|null} userId
   * @returns {Promise<void>}
   */
  async setUser(userId) {
    const next = userId || null
    if (next === userScope) {
      if (!isOpen && typeof indexedDB !== 'undefined') await this.open()
      return
    }

    // Funga database ya mtumiaji aliyetoka kabla ya kubadilisha scope.
    this.close()
    userScope = next

    if (typeof indexedDB === 'undefined') return

    // Ondoa database ya zamani isiyokuwa na scope ya mtumiaji. Data yake ni
    // cache ya server tu na haiwezi kuhusishwa na akaunti yoyote — kuiacha
    // ndio chanzo hasa cha uvujaji kati ya akaunti.
    await deleteDatabaseIfExists(LEGACY_DB_NAME)

    await this.open()
  },

  /**
   * Scope ya sasa ya database ('<userId>' au null kwa kifaa).
   */
  getScope() {
    return userScope
  },

  /**
   * Futa data YOTE ya mtumiaji aliyetoka (sign-out).
   * Huitwa kabla ya kubadilisha scope kwenda `device`.
   * @returns {Promise<void>}
   */
  async clearCurrentUserData() {
    if (!userScope) return
    try {
      this.close()
      await deleteDatabaseIfExists(dbNameFor(userScope))
    } catch (err) {
      console.warn('[LocalDB] Kushindwa kufuta cache ya mtumiaji:', err?.message)
    }
  },
  
  /**
   * Pata taarifa za database.
   * @returns {{ isOpen: boolean, name: string, version: number }}
   */
  getInfo() {
    return {
      isOpen,
      name: dbNameFor(userScope),
      version: DB_VERSION,
      scope: userScope,
    }
  },
  
  /**
   * Pata database instance (kwa matumizi ya ndani).
   * @returns {IDBDatabase|null}
   */
  getDatabase() {
    return db
  },
}

/* ── Store wrappers (CRUD operations) ──────────────────────── */
function createStoreWrapper(storeName) {
  return {
    /**
     * Hifadhi item moja au zaidi.
     * @param {Object|Object[]} item - Item au items kuhifadhi
     * @returns {Promise<void>}
     */
    async put(item) {
      await localDb.open()
      const items = Array.isArray(item) ? item : [item]
      
      return new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite')
        const store = tx.objectStore(storeName)
        
        for (const data of items) {
          store.put(data)
        }
        
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error)
      })
    },
    
    /**
     * Soma item kwa ID.
     * @param {string} id - Item ID
     * @returns {Promise<Object|null>}
     */
    async get(id) {
      await localDb.open()
      
      return new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readonly')
        const store = tx.objectStore(storeName)
        const request = store.get(id)
        
        request.onsuccess = () => resolve(request.result || null)
        request.onerror = () => reject(request.error)
      })
    },
    
    /**
     * Soma items zote.
     * @returns {Promise<Object[]>}
     */
    async getAll() {
      await localDb.open()
      
      return new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readonly')
        const store = tx.objectStore(storeName)
        const request = store.getAll()
        
        request.onsuccess = () => resolve(request.result || [])
        request.onerror = () => reject(request.error)
      })
    },
    
    /**
     * Soma items kwa index.
     * @param {string} indexName - Jina la index
     * @param {*} value - Thamani ya kutafuta
     * @returns {Promise<Object[]>}
     */
    async getByIndex(indexName, value) {
      await localDb.open()
      
      return new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readonly')
        const store = tx.objectStore(storeName)
        const index = store.index(indexName)
        const request = index.getAll(value)
        
        request.onsuccess = () => resolve(request.result || [])
        request.onerror = () => reject(request.error)
      })
    },
    
    /**
     * Futa item kwa ID.
     * @param {string} id - Item ID
     * @returns {Promise<void>}
     */
    async delete(id) {
      await localDb.open()
      
      return new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite')
        const store = tx.objectStore(storeName)
        const request = store.delete(id)
        
        request.onsuccess = () => resolve()
        request.onerror = () => reject(request.error)
      })
    },
    
    /**
     * Futa items zote.
     * @returns {Promise<void>}
     */
    async clear() {
      await localDb.open()
      
      return new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite')
        const store = tx.objectStore(storeName)
        const request = store.clear()
        
        request.onsuccess = () => resolve()
        request.onerror = () => reject(request.error)
      })
    },
    
    /**
     * Hesabu idadi ya items.
     * @returns {Promise<number>}
     */
    async count() {
      await localDb.open()
      
      return new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readonly')
        const store = tx.objectStore(storeName)
        const request = store.count()
        
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
    },
  }
}

/* ── Export store wrappers ─────────────────────────────────── */
export const posts = createStoreWrapper('posts')
export const comments = createStoreWrapper('comments')
export const messages = createStoreWrapper('messages')
export const profiles = createStoreWrapper('profiles')
export const outbox = createStoreWrapper('outbox')
export const metadata = createStoreWrapper('metadata')
export const contentManifests = createStoreWrapper('contentManifests')
export const contentChunks = createStoreWrapper('contentChunks')
export const transferJobs = createStoreWrapper('transferJobs')

export default localDb
