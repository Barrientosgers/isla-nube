/**
 * KeyValueStore backed by IndexedDB, the browser's built-in database.
 *
 * Why IndexedDB and not localStorage: localStorage holds only strings, is
 * limited to about 5 MB, and blocks the page while it reads or writes.
 * IndexedDB stores objects directly (structured clone), allows far more space,
 * and works asynchronously.
 *
 * IndexedDB's API is event-based and older than Promises, so each request is
 * wrapped in a Promise. One object store, "kv", holds everything.
 */

import type { KeyValueStore } from './store.ts'

const DB_NAME = 'isla-nube'
const DB_VERSION = 1
const STORE = 'kv'

export class IndexedDbStore implements KeyValueStore {
  private readonly db: IDBDatabase

  private constructor(db: IDBDatabase) {
    this.db = db
  }

  /** Opens (and on first use creates) the database. Rejects if IndexedDB is unavailable. */
  static async open(name = DB_NAME): Promise<IndexedDbStore> {
    if (typeof indexedDB === 'undefined') throw new Error('IndexedDB is not available')
    const request = indexedDB.open(name, DB_VERSION)
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE)
    }
    return new IndexedDbStore(await promisify(request))
  }

  get(key: string): Promise<unknown> {
    return promisify(this.db.transaction(STORE).objectStore(STORE).get(key))
  }

  async put(key: string, value: unknown): Promise<void> {
    await this.write((store) => store.put(value, key))
  }

  async delete(key: string): Promise<void> {
    await this.write((store) => store.delete(key))
  }

  async keys(): Promise<string[]> {
    const keys = await promisify(this.db.transaction(STORE).objectStore(STORE).getAllKeys())
    return keys.map(String)
  }

  /** Resolves only once the write is committed to disk, not just queued. */
  private write(run: (store: IDBObjectStore) => IDBRequest): Promise<void> {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(STORE, 'readwrite')
      run(tx.objectStore(STORE))
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB write aborted'))
    })
  }
}

function promisify<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}
