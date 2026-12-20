/** Local byte store for post-production sources.
 *
 *  The uploaded source is kept in IndexedDB so a job can resume after a page
 *  reload. Only opaque job ids are keys: the original filename is never
 *  stored, not even locally. When IndexedDB is unavailable (SSR, tests) the
 *  indexed store degrades to a no-op and callers fall back to memory. */

export const SOURCE_DB = 'assist-urban-postproduction'
export const SOURCE_STORE_NAME = 'sources'

export interface StoredSource {
  id: string
  blob: Blob
  contentType: string
  savedAt: string
}

export interface SourceStore {
  put(id: string, blob: Blob, contentType: string): Promise<void>
  get(id: string): Promise<StoredSource | null>
  delete(id: string): Promise<void>
  clear(): Promise<void>
}

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined'
}

function openDb(): Promise<IDBDatabase | null> {
  if (!hasIndexedDb()) return Promise.resolve(null)
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(SOURCE_DB, 1)
      request.onupgradeneeded = () => {
        const db = request.result
        if (!db.objectStoreNames.contains(SOURCE_STORE_NAME)) {
          db.createObjectStore(SOURCE_STORE_NAME, { keyPath: 'id' })
        }
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => resolve(null)
      request.onblocked = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve) => {
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => resolve()
    transaction.onabort = () => resolve()
  })
}

export function indexedDbSourceStore(): SourceStore {
  return {
    async put(id, blob, contentType) {
      const db = await openDb()
      if (!db) return
      const transaction = db.transaction(SOURCE_STORE_NAME, 'readwrite')
      const record: StoredSource = { id, blob, contentType, savedAt: new Date().toISOString() }
      transaction.objectStore(SOURCE_STORE_NAME).put(record)
      await transactionDone(transaction)
      db.close()
    },
    async get(id) {
      const db = await openDb()
      if (!db) return null
      const transaction = db.transaction(SOURCE_STORE_NAME, 'readonly')
      const store = transaction.objectStore(SOURCE_STORE_NAME)
      const record = await new Promise<StoredSource | null>((resolve) => {
        const request = store.get(id)
        request.onsuccess = () => resolve((request.result as StoredSource | undefined) ?? null)
        request.onerror = () => resolve(null)
      })
      await transactionDone(transaction)
      db.close()
      return record
    },
    async delete(id) {
      const db = await openDb()
      if (!db) return
      const transaction = db.transaction(SOURCE_STORE_NAME, 'readwrite')
      transaction.objectStore(SOURCE_STORE_NAME).delete(id)
      await transactionDone(transaction)
      db.close()
    },
    async clear() {
      const db = await openDb()
      if (!db) return
      const transaction = db.transaction(SOURCE_STORE_NAME, 'readwrite')
      transaction.objectStore(SOURCE_STORE_NAME).clear()
      await transactionDone(transaction)
      db.close()
    },
  }
}

/** Deterministic in-memory store (tests and browsers without IndexedDB). */
export function memorySourceStore(): SourceStore {
  const records = new Map<string, StoredSource>()
  return {
    async put(id, blob, contentType) {
      records.set(id, { id, blob, contentType, savedAt: new Date().toISOString() })
    },
    async get(id) {
      return records.get(id) ?? null
    },
    async delete(id) {
      records.delete(id)
    },
    async clear() {
      records.clear()
    },
  }
}
