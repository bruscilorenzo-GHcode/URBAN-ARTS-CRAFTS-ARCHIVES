import { describe, expect, it } from 'vitest'
import { buildStoriesFromParagraphs } from '../src/assist-urban/docx/parse'
import { preflightImportedStories, preflightReportText } from '../src/assist-urban/docx/preflight'
import type { ResolvedStoryGeo } from '../src/assist-urban/docx/geolocate'

const ZONE = { id: 'beirut', name: 'Beirut', city: 'Beirut', center: [33.8938, 35.5018] as [number, number], zoom: 13 }
const geo = (source: ResolvedStoryGeo['source'], index: string | null = 'gr_r8_33.8950_35.5100'): ResolvedStoryGeo => ({
  source, index, res: source === 'document' ? 8 : source === 'geocode' ? 7 : null, confidence: source === 'none' ? 0 : 0.9, label: source,
})

function parsed(storyBlocks: string[]) {
  return buildStoriesFromParagraphs([
    { text: 'Dossier di prova' },
    ...storyBlocks.flatMap((block) => block.split('\n').map((text) => ({ text }))),
  ])
}

describe('import formatting preflight', () => {
  it('passes a well-formed numbered dossier with geo, themes and photos', () => {
    const doc = parsed([
      '1. La piazza\nBeirut, piazza dei Martiri. Venerdì 6 novembre, ore 10.31.\nTesto della storia abbastanza lungo da superare il minimo.\nTemi: memoria, spazio pubblico\nSulla mappa: punto (33.8932, 35.5058)',
      '2. Il vicolo\nBeirut, Gemmayzeh.\nSecondo testo della storia, anche questo abbastanza lungo.\nSulla mappa: quartiere',
    ])
    const report = preflightImportedStories({
      documentTitle: doc.title,
      source: 'docx',
      stories: doc.stories.map((draft, i) => ({ draft, geo: i === 0 ? geo('document') : geo('geocode'), themes: i === 0 ? ['memoria', 'spazio pubblico'] : [] })),
      zone: ZONE,
      allowedThemes: ['memoria', 'spazio pubblico', 'festival'],
    })
    expect(report.ok).toBe(true)
    expect(report.errors).toBe(0)
    expect(report.stats).toMatchObject({ stories: 2, withGeo: 2, withTitle: 2, withPlace: 2 })
    expect(report.stats.withGeo).toBe(2)
  })

  it('flags malformed map lines, missing geo and coordinates in the place line as errors/warnings', () => {
    const doc = parsed([
      '1. Senza mappa\nBeirut, zona porto.\nTesto abbastanza lungo per essere una storia valida.\nSulla mappa: forse vicino al mare',
      '2. Coordinate nel luogo\nBeirut 33.8932, 35.5058\nAltro testo abbastanza lungo per la seconda scheda.\nSulla mappa: punto (999, 35.5)',
    ])
    const report = preflightImportedStories({
      documentTitle: doc.title,
      source: 'docx',
      stories: doc.stories.map((draft) => ({ draft, geo: geo('none', null) })),
      zone: ZONE,
      allowedThemes: ['festival'],
    })
    expect(report.ok).toBe(false)
    expect(report.issues.map((item) => item.code)).toEqual(expect.arrayContaining(['geo-line-malformed', 'place-has-coordinates']))
    expect(report.issues.find((item) => item.code === 'geo-line-malformed')?.storyIndex).toBe(1)
  })

  it('warns about a missing geo line without blocking, and suggests the accepted syntax', () => {
    const doc = parsed([
      '1. Storia senza mappa\nBeirut, Hamra.\nTesto della storia abbastanza lungo da essere valido.',
    ])
    const report = preflightImportedStories({
      documentTitle: doc.title,
      source: 'docx',
      stories: [{ draft: doc.stories[0]!, geo: geo('none', null) }],
      zone: ZONE,
    })
    expect(report.ok).toBe(true)
    expect(report.warnings).toBeGreaterThan(0)
    expect(report.issues.some((item) => item.code === 'geo-missing')).toBe(true)
  })

  it('does not put a character limit on texts and still blocks points too far from the selected zone', () => {
    const longText = 'parola '.repeat(3000)
    const longDoc = parsed([
      `1. Testo lungo\nBeirut, Hamra.\n${longText}\nSulla mappa: punto (33.8932, 35.5058)`,
    ])
    const longReport = preflightImportedStories({
      documentTitle: longDoc.title,
      source: 'docx',
      stories: longDoc.stories.map((draft) => ({ draft, geo: geo('document') })),
      zone: ZONE,
    })
    expect(longDoc.stories[0]!.text.length).toBeGreaterThan(4000)
    expect(longReport.issues.some((item) => /text|chars/.test(item.code))).toBe(false)
    expect(longReport.ok).toBe(true)

    const farDoc = parsed([
      '1. Fuori zona\nBeirut, Hamra.\nTesto normale abbastanza lungo per questa scheda.\nSulla mappa: punto (40.8456, 14.3288)',
    ])
    const farReport = preflightImportedStories({
      documentTitle: farDoc.title,
      source: 'docx',
      stories: farDoc.stories.map((draft) => ({ draft, geo: geo('document') })),
      zone: ZONE,
    })
    expect(farReport.ok).toBe(false)
    expect(farReport.issues.map((item) => item.code)).toContain('geo-point-too-far')
    expect(preflightReportText(farReport, 'it')).toContain('ERRORE')
    expect(preflightReportText(farReport, 'en')).toContain('ERROR')
  })

  it('reports geocoding failure, unknown themes and duplicate titles as warnings', () => {
    const doc = parsed([
      '1. Stessa storia\nBeirut, Quartiere Inesistente.\nTesto abbastanza lungo per la prima scheda di prova.\nTemi: tema sconosciuto\nSulla mappa: quartiere',
      '2. Stessa storia\nBeirut, Hamra.\nTesto abbastanza lungo per la seconda scheda di prova.\nSulla mappa: quartiere',
    ])
    const report = preflightImportedStories({
      documentTitle: doc.title,
      source: 'pdf',
      stories: doc.stories.map((draft) => ({ draft, geo: geo('none', null) })),
      zone: ZONE,
      allowedThemes: ['festival'],
    })
    const codes = report.issues.map((item) => item.code)
    expect(codes).toEqual(expect.arrayContaining(['themes-unknown', 'story-duplicate-title', 'geo-geocode-failed']))
  })
})
