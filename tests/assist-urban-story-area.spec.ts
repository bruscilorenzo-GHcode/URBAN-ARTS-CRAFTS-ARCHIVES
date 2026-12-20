import { describe, expect, it, vi } from 'vitest'
import { publishStory } from '../src/assist-urban/story'
import { reverseGeocode } from '../src/assist-urban/geocode'
import { haversineKm, nearestActiveZone } from '../src/assist-urban/nearest-zone'
import { SEED_ZONES } from '../src/assist-urban/pipeline/dramaturgical-zones'
import { clearDraft, loadDraft, saveDraft } from '../src/assist-urban/draft-store'

describe('story zone/area metadata', () => {
  it('stores and scrubs the author-chosen area without touching the text', async () => {
    const out = await publishStory({
      text: 'Testo originale della versione.',
      ts: '2026-12-18T00:00:00.000Z',
      lang: 'it',
      dz: 'beirut',
      area: '  Gemmayzeh, Beirut  contatto mario@example.com  ',
    }, { geo_mode: 'none', allow_dispatch: true })
    expect(out.story.text).toBe('Testo originale della versione.')
    expect(out.story.area).toBe('Gemmayzeh, Beirut contatto █')
    expect(out.story.scrubbed_terms).toBeGreaterThanOrEqual(1)
  })

  it('omits area when empty and keeps no coordinate-like keys', async () => {
    const out = await publishStory({ text: 'Testo', dz: 'beirut', area: '   ' }, { geo_mode: 'none', allow_dispatch: true })
    expect(out.story.area).toBeUndefined()
    expect(JSON.stringify(out.story)).not.toMatch(/"(?:lat|lon|latitude|longitude)"\s*:/)
  })
})

describe('automatic zone detection', () => {
  it('picks the nearest active zone by distance', () => {
    const near = nearestActiveZone([33.8938, 35.5018], SEED_ZONES)
    expect(near?.zone.id).toBe('beirut')
    const nearScicli = nearestActiveZone([36.79, 14.7], SEED_ZONES)
    expect(nearScicli?.zone.id).toBe('napoli_est')
    expect(haversineKm([0, 0], [0, 0])).toBe(0)
    expect(nearestActiveZone([NaN, 0], SEED_ZONES)).toBeNull()
  })

  it('parses a reverse-geocoded area label from the proxy', async () => {
    const fetcher = vi.fn(async (_input: RequestInfo | URL) => new Response(JSON.stringify({
      features: [{ properties: { district: 'Gemmayzeh', city: 'Beirut', name: 'Rue Gouraud' } }],
    }), { status: 200 }))
    const area = await reverseGeocode(33.8968, 35.511, fetcher as unknown as typeof fetch)
    expect(area).toMatchObject({ area: 'Gemmayzeh, Beirut', city: 'Beirut' })
    expect(String(fetcher.mock.calls[0]?.[0] ?? '')).toContain('/api/geocode?reverse=1&lat=33.8968&lon=35.511')
    expect(await reverseGeocode(999, 0, fetcher as unknown as typeof fetch)).toBeNull()
  })
})

describe('draft store keeps the chosen area', () => {
  it('round-trips area, and old drafts default to an empty area', () => {
    const map = new Map<string, string>()
    const storage = {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => { map.set(key, value) },
      removeItem: (key: string) => { map.delete(key) },
    }
    saveDraft(storage, 'beirut', { text: 'Testo', lang: 'it', area: 'Gemmayzeh', themes: ['parking_mode'], comparative: false, geoMode: 'grid', point: [33.89, 35.5] })
    expect(loadDraft(storage, 'beirut')).toMatchObject({ area: 'Gemmayzeh', themes: ['parking_mode'], text: 'Testo' })
    map.set('assist-urban.draft.v1:beirut', JSON.stringify({ text: 'Vecchia', lang: 'it', comparative: false, geoMode: 'grid', point: null }))
    expect(loadDraft(storage, 'beirut')?.area).toBe('')
    clearDraft(storage, 'beirut')
    expect(loadDraft(storage, 'beirut')).toBeNull()
  })
})
