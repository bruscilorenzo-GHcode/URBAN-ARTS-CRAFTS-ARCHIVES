import { afterEach, describe, expect, it, vi } from 'vitest'
import { readZipArchive } from '../src/assist-urban/docx/zip'
import { parseDocxStories } from '../src/assist-urban/docx/parse'
import {
  AREA_RES,
  DOCUMENT_POINT_RES,
  geolocateDocumentStory,
  placeQueryCandidates,
  resolveGeoSpec,
} from '../src/assist-urban/docx/geolocate'
import {
  publishDocumentStory,
  toImportedStoryPayload,
  type ImportedStoryDraft,
} from '../src/assist-urban/docx/publish'
import { publishStory } from '../src/assist-urban/story'
import { makeSampleDocx } from './fixtures/docx'

const CONSENT = { geo_mode: 'grid' as const, allow_dispatch: true }
const CENTER: [number, number] = [33.8938, 35.5018]

function photonFeature(lon: number, lat: number, properties: Record<string, string> = {}) {
  return { geometry: { coordinates: [lon, lat] }, properties }
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('docx zip + parser', () => {
  it('reads stored and deflated entries', async () => {
    const stored = await readZipArchive(await makeSampleDocx())
    expect(stored.entries.has('word/document.xml')).toBe(true)
    const deflated = await readZipArchive(await makeSampleDocx({ compress: true }))
    const documentXml = new TextDecoder().decode(deflated.entries.get('word/document.xml'))
    expect(documentXml).toContain('1. La piazza')
  })

  it('splits numbered cards, keeps text verbatim and removes map instructions', async () => {
    const parsed = await parseDocxStories(await makeSampleDocx({ compress: true }))
    expect(parsed.title).toBe('Varchi. Prova sintetica')
    expect(parsed.stories).toHaveLength(2)
    const [first, second] = parsed.stories
    expect(first).toMatchObject({
      index: 1,
      title: 'La piazza',
      place: 'Beirut, accanto a piazza dei Martiri, centro',
      when: 'Venerdì 6 novembre, ore 10.31.',
      geoSpec: { kind: 'point', lat: 33.8932, lon: 35.5058 },
    })
    expect(first!.text).toContain('1. La piazza')
    expect(first!.text).toContain('Testo della prima storia con & simboli.')
    expect(first!.text).toContain('Perché questo punto: un passaggio che esiste solo per chi lo conosce.')
    expect(first!.text).toContain('Legami: 2, 3')
    expect(first!.text).not.toContain('Sulla mappa')
    expect(first!.text).not.toContain('33.8932')
    expect(first!.text).not.toContain('IMG_segreta')
    expect(first!.photo).toMatchObject({ contentType: 'image/jpeg' })
    expect(Array.from(first!.photo!.bytes)).toEqual([0xff, 0xd8, 0xff, 0xd9])

    expect(second).toMatchObject({
      index: 2,
      title: 'Il vicolo',
      geoSpec: { kind: 'area', place: 'Beirut, Gemmayzeh, zarub al-haramiyya' },
    })
    expect(second!.photo?.contentType).toBe('image/png')
    expect(second!.text).not.toContain('Originale')
  })

  it('rejects a zip that is not a docx and documents without stories', async () => {
    const notDocx = await import('./fixtures/docx').then(({ buildZip, encodeUtf8 }) =>
      buildZip([{ name: 'readme.txt', bytes: encodeUtf8('nope') }]))
    await expect(parseDocxStories(notDocx)).rejects.toThrow(/word\/document\.xml/)
    const noStories = await import('./fixtures/docx').then(({ buildZip, encodeUtf8 }) =>
      buildZip([{ name: 'word/document.xml', bytes: encodeUtf8('<w:document><w:body><w:p><w:r><w:t>Solo testo</w:t></w:r></w:p></w:body></w:document>') }]))
    await expect(parseDocxStories(noStories)).rejects.toThrow(/numbered story cards/)
  })
})

describe('automatic geolocation of parsed stories', () => {
  it('turns an explicit document point into an anonymous r8 cell without raw coordinates', async () => {
    const geo = await resolveGeoSpec({ kind: 'point', lat: 33.8932, lon: 35.5058 })
    expect(geo.source).toBe('document')
    expect(geo.res).toBe(DOCUMENT_POINT_RES)
    expect(geo.index).toMatch(/^gr_r8_/)
    expect(JSON.stringify(geo)).not.toContain('33.8932')
    expect(JSON.stringify(geo)).not.toContain('35.5058')
  })

  it('geocodes a “quartiere” through Photon and keeps it at r7 area resolution', async () => {
    const calls: string[] = []
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      calls.push(url)
      if (url.includes('Gemmayzeh')) {
        return json(200, { features: [photonFeature(35.511, 33.8968, { name: 'Gemmayzeh', city: 'Beirut', country: 'Lebanon' })] })
      }
      return json(200, { features: [] })
    })
    const parsed = await parseDocxStories(await makeSampleDocx())
    const geo = await geolocateDocumentStory(parsed.stories[1]!, {
      zoneCenter: CENTER,
      city: 'Beirut',
      fetcher: fetcher as unknown as typeof fetch,
    })
    expect(geo).toMatchObject({ source: 'geocode', res: AREA_RES, query: 'Gemmayzeh, Beirut' })
    expect(geo.index).toMatch(/^gr_r7_/)
    expect(geo.label).toBe('Gemmayzeh, Beirut, Lebanon')
    expect(calls[0]).toContain('lat=33.8938')
    expect(calls[0]).toContain('lon=35.5018')
    expect(JSON.stringify(geo)).not.toContain('33.8968')
    expect(JSON.stringify(geo)).not.toContain('35.511')
  })

  it('builds useful candidates for the pilot dossier places', () => {
    expect(placeQueryCandidates('Beirut, Golf Club del Libano, tra Ouzaʿi e la strada dell’aeroporto', 'Beirut'))
      .toEqual(expect.arrayContaining(['Golf Club del Libano, Beirut', 'Golf Club du Liban, Beirut', 'Ouzai, Beirut']))
    expect(placeQueryCandidates('Beirut, la salita dietro Gemmayzeh, verso la zona dei Sursock', 'Beirut'))
      .toEqual(expect.arrayContaining(['Gemmayzeh, Beirut', 'Sursock, Beirut']))
  })

  it('rejects a far-away geocoder result instead of silently placing it in another country', async () => {
    const fetcher = vi.fn(async () => json(200, {
      features: [photonFeature(28.108, -26.155, { name: 'Golf Club Johannesburg', country: 'South Africa' })],
    }))
    const geo = await geolocateDocumentStory({
      geoSpec: { kind: 'area', place: 'Beirut, Gemmayzeh' },
      place: 'Beirut, Gemmayzeh',
      placeLine: 'Beirut, Gemmayzeh',
    }, { zoneCenter: CENTER, city: 'Beirut', fetcher: fetcher as unknown as typeof fetch })
    expect(geo.source).toBe('none')
    expect(geo.index).toBeNull()
  })

  it('keeps geo.source=none when the instruction has no location', async () => {
    const geo = await resolveGeoSpec({ kind: 'none' })
    expect(geo).toEqual({ source: 'none', index: null, res: null, confidence: 0, label: '', detail: expect.any(String) })
  })
})

describe('publish document-derived stories', () => {
  function importedDraft(overrides: Partial<ImportedStoryDraft> = {}): ImportedStoryDraft {
    return {
      index: 1,
      title: 'La piazza',
      place: 'Beirut, piazza dei Martiri',
      when: 'Venerdì 6 novembre, ore 10.31.',
      placeLine: 'Beirut, piazza dei Martiri. Venerdì 6 novembre, ore 10.31.',
      text: '1. La piazza\n\nBeirut, piazza dei Martiri. Venerdì 6 novembre, ore 10.31.\n\nTesto della storia.',
      geoSpec: { kind: 'point', lat: 33.8932, lon: 35.5058 },
      geo: { source: 'document', index: 'gr_r8_33.8950_35.5100', res: 8, confidence: 0.95, label: 'punto nel documento' },
      lang: 'it',
      photo: { contentType: 'image/jpeg', bytes: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]) },
      ...overrides,
    }
  }

  it('builds a story payload with the anonymous cell and no coordinates', () => {
    const payload = toImportedStoryPayload(importedDraft(), [{ id: 'a'.repeat(18), kind: 'image', size: 4 }], {
      dz: 'beirut', consent: CONSENT, now: () => '2026-12-18T00:00:00.000Z',
    })
    expect(payload.note).toMatchObject({
      lang: 'it',
      dz: 'beirut',
      ts: '2026-12-18T00:00:00.000Z',
      comparative: false,
      media: [{ id: 'a'.repeat(18), kind: 'image', size: 4 }],
      geo_index: { index: 'gr_r8_33.8950_35.5100', res: 8 },
    })
    expect(JSON.stringify(payload)).not.toMatch(/"(?:lat|lon|latitude|longitude)"\s*:/)
    expect(payload.consent.allow_dispatch).toBe(true)
  })

  it('drops the cell when consent is none and refuses invalid drafts', () => {
    const payload = toImportedStoryPayload(importedDraft(), [], {
      dz: 'beirut', consent: { geo_mode: 'none', allow_dispatch: true }, now: () => '2026-12-18T00:00:00.000Z',
    })
    expect(payload.note.geo_index).toBeUndefined()
    expect(() => toImportedStoryPayload(importedDraft({ text: '  ' }), [], { dz: 'beirut', consent: CONSENT }))
      .toThrow(/text required/)
    expect(() => toImportedStoryPayload(importedDraft(), [], { dz: '../x', consent: CONSENT }))
      .toThrow(/dz required/)
    expect(() => toImportedStoryPayload(importedDraft(), [], {
      dz: 'beirut', consent: { geo_mode: 'grid', allow_dispatch: false },
    })).toThrow(/consent/)
  })

  it('uploads the embedded photo once and posts the story once', async () => {
    const fetchCalls: { url: string; init?: RequestInit }[] = []
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      fetchCalls.push({ url: String(input), init })
      return json(200, { story: { id: 'st_import', geo: { index: 'gr_r8_33.8950_35.5100', res: 8 } }, editToken: 'tok' })
    })
    const upload = vi.fn(async (_blob: Blob, _contentType: string) => ({ id: 'b'.repeat(18), kind: 'image' as const, size: 4 }))
    const result = await publishDocumentStory(importedDraft(), {
      dz: 'beirut',
      consent: CONSENT,
      upload,
      fetchImpl: fetcher as unknown as typeof fetch,
      now: () => '2026-12-18T00:00:00.000Z',
    })
    expect(result.editToken).toBe('tok')
    expect(upload).toHaveBeenCalledTimes(1)
    expect(fetchCalls).toHaveLength(1)
    expect(fetchCalls[0]!.url).toBe('/api/story')
    const body = String(fetchCalls[0]!.init?.body)
    expect(body).not.toMatch(/"(?:lat|lon|latitude|longitude)"\s*:/)
    expect(body).toContain('gr_r8_33.8950_35.5100')
    const parsed = JSON.parse(body) as { note: { text: string; media: { id: string }[] } }
    expect(parsed.note.media[0]!.id).toBe('b'.repeat(18))
  })

  it('produces a record accepted by the existing story pipeline without exact coordinates', async () => {
    const parsed = await parseDocxStories(await makeSampleDocx())
    const geo = await resolveGeoSpec(parsed.stories[0]!.geoSpec)
    const out = await publishStory({
      text: parsed.stories[0]!.text,
      ts: '2026-12-18T00:00:00.000Z',
      lang: 'it',
      dz: 'beirut',
      media: [{ id: 'c'.repeat(18), kind: 'image', size: 4 }],
      geo_index: { index: geo.index!, res: geo.res! },
    }, CONSENT)
    expect(out.story.dz).toBe('beirut')
    expect(out.story.geo).toEqual({ index: geo.index, res: 8 })
    expect(out.story.text).not.toContain('33.8932')
    expect(out.story.text).not.toContain('35.5058')
    expect(out.story.text).not.toContain('IMG_segreta')
    expect(JSON.stringify(out.story)).not.toMatch(/"(?:lat|lon|latitude|longitude)"\s*:/)
  })
})
