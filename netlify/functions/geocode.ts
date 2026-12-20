// Same-origin geocoding proxy: the browser asks /api/geocode, the function
// forwards to Photon (no CORS problem on the deployed site). Fixed upstream
// hosts, allow-listed query params, bounded input. Supports forward search
// (?q=...) and reverse lookup (?reverse=1&lat=..&lon=..).

const PHOTON_SEARCH_URL = 'https://photon.komoot.io/api/'
const PHOTON_REVERSE_URL = 'https://photon.komoot.io/reverse'
const MAX_QUERY = 200

function json(status: number, data: unknown): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  })
}

function validCoord(latRaw: string | null, lonRaw: string | null): { lat: number; lon: number } | null {
  if (latRaw === null || lonRaw === null) return null
  const lat = Number(latRaw)
  const lon = Number(lonRaw)
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null
  return { lat, lon }
}

export default async function handler(request: Request): Promise<Response> {
  if (request.method !== 'GET') return json(405, { error: 'Method not allowed' })
  const requestUrl = new URL(request.url)
  const reverseRaw = requestUrl.searchParams.get('reverse')
  const reverse = reverseRaw === '1' || reverseRaw === 'true'
  let upstreamUrl: string
  if (reverse) {
    const coords = validCoord(requestUrl.searchParams.get('lat'), requestUrl.searchParams.get('lon'))
    if (!coords) return json(400, { error: 'reverse lookup needs valid lat and lon' })
    upstreamUrl = `${PHOTON_REVERSE_URL}?${new URLSearchParams({ lat: String(coords.lat), lon: String(coords.lon), limit: '1' }).toString()}`
  } else {
    const q = (requestUrl.searchParams.get('q') ?? '').trim()
    if (!q || q.length > MAX_QUERY) return json(400, { error: 'q is required (1–200 characters)' })
    const params = new URLSearchParams({ q, limit: '5' })
    const coords = validCoord(requestUrl.searchParams.get('lat'), requestUrl.searchParams.get('lon'))
    if (coords) {
      params.set('lat', String(coords.lat))
      params.set('lon', String(coords.lon))
    }
    upstreamUrl = `${PHOTON_SEARCH_URL}?${params.toString()}`
  }
  try {
    const signal = typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal
      ? AbortSignal.timeout(15_000)
      : undefined
    const upstream = await fetch(upstreamUrl, {
      headers: { Accept: 'application/json', 'User-Agent': 'urban-assist-lab/1.0' },
      ...(signal ? { signal } : {}),
    })
    if (!upstream.ok) return json(502, { error: `Geocoder upstream error (${upstream.status})` })
    const text = await upstream.text()
    return new Response(text, {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3600' },
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'geocoder unreachable'
    return json(502, { error: 'Geocoder unreachable', detail: message.slice(0, 200) })
  }
}
