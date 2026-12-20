import { afterEach, describe, expect, it, vi } from 'vitest'
import handler from '../netlify/functions/geocode'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('geocode proxy API', () => {
  it('forwards bounded query params to Photon and returns JSON', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ features: [{ geometry: { coordinates: [35.5, 33.89] }, properties: { name: 'Gemmayzeh' } }] }), { status: 200, headers: { 'content-type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)
    const res = await handler(new Request('https://example.test/api/geocode?q=Gemmayzeh%2C%20Beirut&lat=33.8938&lon=35.5018&ignored=1'))
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('application/json')
    expect(await res.json()).toMatchObject({ features: [{ properties: { name: 'Gemmayzeh' } }] })
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toContain('https://photon.komoot.io/api/?')
    expect(url).toContain('q=Gemmayzeh%2C+Beirut')
    expect(url).toContain('lat=33.8938')
    expect(url).toContain('lon=35.5018')
    expect(url).not.toContain('ignored')
    expect((init.headers as Record<string, string>)['User-Agent']).toContain('urban-assist-lab')
  })

  it('rejects invalid methods, missing/oversized query and out-of-range bias', async () => {
    expect((await handler(new Request('https://example.test/api/geocode', { method: 'POST' }))).status).toBe(405)
    expect((await handler(new Request('https://example.test/api/geocode?q='))).status).toBe(400)
    expect((await handler(new Request(`https://example.test/api/geocode?q=${'x'.repeat(201)}`))).status).toBe(400)
    const fetchMock = vi.fn(async () => new Response('{"features":[]}', { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    const res = await handler(new Request('https://example.test/api/geocode?q=Beirut&lat=999&lon=999'))
    expect(res.status).toBe(200)
    const [url] = fetchMock.mock.calls[0] as unknown as [string]
    expect(url).not.toContain('lat=')
    expect(url).not.toContain('lon=')
  })

  it('reports upstream failures', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('busy', { status: 503 })))
    const upstream = await handler(new Request('https://example.test/api/geocode?q=Beirut'))
    expect(upstream.status).toBe(502)
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('down') }))
    const down = await handler(new Request('https://example.test/api/geocode?q=Beirut'))
    expect(down.status).toBe(502)
  })
})

describe('reverse geocode through the proxy', () => {
  it('forwards a reverse lookup to Photon reverse with validated coordinates', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ features: [{ properties: { locality: 'Gemmayzeh', city: 'Beirut' } }] }), { status: 200, headers: { 'content-type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)
    const res = await handler(new Request('https://example.test/api/geocode?reverse=1&lat=33.8968&lon=35.511'))
    expect(res.status).toBe(200)
    const [url] = fetchMock.mock.calls[0] as unknown as [string]
    expect(url).toContain('https://photon.komoot.io/reverse?')
    expect(url).toContain('lat=33.8968')
    expect(url).toContain('lon=35.511')
    expect((await handler(new Request('https://example.test/api/geocode?reverse=1&lat=999&lon=35'))).status).toBe(400)
  })
})
