import { describe, expect, it } from 'vitest'
import { conicRing, extractPaletteFromRgba } from '../src/assist-urban/dominant-color'
import { lookupPilotTranslations } from '../src/assist-urban/docx/pilot-translations'
import { publishStory } from '../src/assist-urban/story'
import { toImportedStoryPayload, type ImportedStoryDraft } from '../src/assist-urban/docx/publish'

function pixels(colors: [number, number, number, number][]): Uint8ClampedArray {
  const out = new Uint8ClampedArray(colors.length * 4)
  colors.forEach(([r, g, b, a], index) => {
    out[index * 4] = r
    out[index * 4 + 1] = g
    out[index * 4 + 2] = b
    out[index * 4 + 3] = a
  })
  return out
}

describe('dominant colour palette for map thumbnails', () => {
  it('picks frequent photo colours and skips pure white background', () => {
    const colors: [number, number, number, number][] = [
      [250, 250, 250, 255], [250, 250, 250, 255], [250, 250, 250, 255],
      [240, 16, 16, 255], [236, 20, 20, 255], [238, 18, 18, 255], [240, 16, 16, 255],
      [16, 16, 240, 255],
    ]
    const palette = extractPaletteFromRgba(pixels(colors), 4, 2)
    expect(palette).not.toBeNull()
    expect(palette!.dominant).toBe('#f01010')
    expect(palette!.palette[0]).toBe('#f01010')
    expect(palette!.palette).toContain('#1010f0')
    expect(palette!.palette).not.toContain('#fbfbfb')
  })

  it('ignores transparent pixels and returns null for an empty sample', () => {
    expect(extractPaletteFromRgba(pixels([[255, 0, 0, 0], [0, 0, 0, 0]]), 2, 1)).toBeNull()
  })

  it('builds a conic ring from the palette', () => {
    expect(conicRing(['#ef1010', '#1010f0'])).toBe('conic-gradient(#ef1010 0% 50%, #1010f0 50% 100%)')
    expect(conicRing(['#ef1010'])).toBe('#ef1010')
  })
})

describe('sidecar IT/EN/AR translations', () => {
  it('matches the pilot cards by index, title and an exact Italian sample', () => {
    const original = `1. L’uovo e la recinzione\nBeirut, accanto a piazza dei Martiri, centro. Venerdì 6 novembre, ore 10.31.\n\nA Hamra ho preso un minivan di quelli collettivi.`
    const translations = lookupPilotTranslations({ index: 1, title: 'L’uovo e la recinzione', text: original })
    expect(translations?.en).toContain('1. The Egg and the Fence')
    expect(translations?.en).toContain('Why this point:')
    expect(translations?.ar).toContain('البيضة والسياج')
    expect(translations?.ar).toContain('لماذا هذه النقطة:')
    expect(translations?.en).not.toContain('33.8932')
    expect(lookupPilotTranslations({ index: 1, title: 'Altro titolo', text: original })).toBeNull()
    expect(lookupPilotTranslations({ index: 1, title: 'L’uovo e la recinzione', text: 'testo diverso' })).toBeNull()
  })

  it('keeps translations in a separate field and scrubs them too', async () => {
    const original = 'Testo originale del cittadino, non riscritto.'
    const out = await publishStory({
      text: original,
      ts: '2026-12-18T00:00:00.000Z',
      lang: 'it',
      dz: 'beirut',
      translations: {
        en: 'Original citizen text, contact mario@example.com',
        ar: 'نص المواطن الأصلي',
        fr: 'ignored language',
        it: '   ',
      },
    }, { geo_mode: 'none', allow_dispatch: true })
    expect(out.story.text).toBe(original)
    expect(out.story.translations?.en).toBe('Original citizen text, contact █')
    expect(out.story.translations?.ar).toBe('نص المواطن الأصلي')
    expect(out.story.translations).not.toHaveProperty('fr')
    expect(out.story.translations).not.toHaveProperty('it')
    expect(out.story.scrubbed_terms).toBeGreaterThanOrEqual(1)
  })

  it('carries translations into the imported story payload', () => {
    const draft: ImportedStoryDraft = {
      index: 1,
      title: 'La piazza',
      place: 'Beirut',
      when: '',
      placeLine: 'Beirut',
      text: '1. La piazza\n\nTesto.',
      geoSpec: { kind: 'point', lat: 33.8932, lon: 35.5058 },
      geo: { source: 'document', index: 'gr_r8_33.8950_35.5100', res: 8, confidence: 0.95, label: 'punto nel documento' },
      lang: 'it',
      translations: { en: '1. The square\n\nText.', ar: '١. الساحة\n\nنص.' },
    }
    const payload = toImportedStoryPayload(draft, [], {
      dz: 'beirut', consent: { geo_mode: 'grid', allow_dispatch: true }, now: () => '2026-12-18T00:00:00.000Z',
    })
    expect(payload.note.text).toBe('1. La piazza\n\nTesto.')
    expect(payload.note.translations).toEqual({ en: '1. The square\n\nText.', ar: '١. الساحة\n\nنص.' })
  })
})
