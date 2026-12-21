/** Resolve a media reference: seed assets are static files, uploaded media go
 *  through the opaque-id API. */
export function mediaUrl(id: string): string {
  if (id.startsWith('seed:')) return `/seed/${id.slice(5)}`
  if (id.startsWith('/') || id.startsWith('data:')) return id
  return `/api/media?id=${encodeURIComponent(id)}`
}
