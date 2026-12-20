/** Netlify-Blobs compatible facade backed by Vercel Blob (private store).
 *  The API handlers keep their original contract; on Vercel they persist to
 *  the private Blob store named by BLOB_STORE_ID with OIDC credentials. */

import { del, get as getBlob, head, list as listBlobs, put } from '@vercel/blob'

interface StoreOptions {
  consistency?: string
}

interface SetOptions {
  metadata?: Record<string, unknown> & { contentType?: string }
}

interface GetOptions {
  type?: 'json' | 'arrayBuffer' | 'text' | 'stream'
}

interface ListOptions {
  prefix?: string
}

function toBase64Url(value: string): string {
  const bytes = new TextEncoder().encode(value)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function fromBase64Url(value: string): string {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/')
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4)
  const binary = atob(padded)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return new TextDecoder().decode(bytes)
}

function storePrefix(storeName: string): string {
  return `v1/${storeName}/`
}

function blobPath(storeName: string, key: string): string {
  return `${storePrefix(storeName)}${toBase64Url(key)}`
}

function keyFromPathname(storeName: string, pathname: string): string | null {
  const prefix = storePrefix(storeName)
  if (!pathname.startsWith(prefix)) return null
  const encoded = pathname.slice(prefix.length).split('/')[0] ?? ''
  try { return fromBase64Url(encoded) } catch { return null }
}

async function readBlob(storeName: string, key: string): Promise<{ bytes: ArrayBuffer; contentType: string } | null> {
  const result = await getBlob(blobPath(storeName, key), { access: 'private', useCache: false })
  if (!result || result.statusCode !== 200 || !result.stream) return null
  const bytes = await new Response(result.stream).arrayBuffer()
  return { bytes, contentType: result.blob.contentType || 'application/octet-stream' }
}

export function getStore(storeName: string, _options?: StoreOptions) {
  return {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    async get(key: string, options?: GetOptions): Promise<any> {
      const result = await readBlob(storeName, key)
      if (!result) return null
      if (options?.type === 'json') return JSON.parse(new TextDecoder().decode(result.bytes))
      if (options?.type === 'arrayBuffer') return result.bytes
      if (options?.type === 'stream') return new Response(result.bytes).body
      return new TextDecoder().decode(result.bytes)
    },
    async getMetadata(key: string): Promise<{ metadata: { contentType: string } } | null> {
      try {
        const result = await head(blobPath(storeName, key))
        return { metadata: { contentType: result.contentType || 'application/octet-stream' } }
      } catch {
        return null
      }
    },
    async set(key: string, data: string | ArrayBuffer | ArrayBufferView, options?: SetOptions): Promise<void> {
      const contentType = options?.metadata?.contentType
      const body = typeof data === 'string'
        ? data
        : data instanceof ArrayBuffer
          ? new Uint8Array(data)
          : new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
      await put(blobPath(storeName, key), body as never, {
        access: 'private',
        addRandomSuffix: false,
        allowOverwrite: true,
        ...(contentType ? { contentType } : {}),
      })
    },
    async setJSON(key: string, value: unknown): Promise<void> {
      await put(blobPath(storeName, key), JSON.stringify(value), {
        access: 'private',
        addRandomSuffix: false,
        allowOverwrite: true,
        contentType: 'application/json',
      })
    },
    async list(options?: ListOptions): Promise<{ blobs: Array<{ key: string }> }> {
      const prefix = storePrefix(storeName)
      const wanted = options?.prefix ?? ''
      const keys: string[] = []
      let cursor: string | undefined
      do {
        const page = await listBlobs({ prefix, limit: 1000, ...(cursor ? { cursor } : {}) })
        for (const blob of page.blobs) {
          const key = keyFromPathname(storeName, blob.pathname)
          if (key !== null && key.startsWith(wanted)) keys.push(key)
        }
        cursor = page.hasMore ? page.cursor : undefined
      } while (cursor)
      keys.sort()
      return { blobs: keys.map((key) => ({ key })) }
    },
    async delete(key: string): Promise<void> {
      try {
        await del(blobPath(storeName, key))
      } catch {
        // Deleting a missing blob is a no-op for the API callers.
      }
    },
  }
}

export type BlobStore = ReturnType<typeof getStore>
