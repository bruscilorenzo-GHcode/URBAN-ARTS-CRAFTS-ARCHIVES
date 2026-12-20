import { describe, expect, it } from 'vitest'
import { publishStory } from '../src/assist-urban/story'
import {
  allThemeOptions,
  filterStoriesByThemes,
  normalizeStoryTheme,
  suggestedThemesForZone,
  themeCounts,
  themeLabel,
  emptyThemeFilters,
} from '../src/assist-urban/story-themes'
import { SEED_ZONES } from '../src/assist-urban/pipeline/dramaturgical-zones'
import { PILOT_STORY_THEMES } from '../src/assist-urban/docx/pilot-translations'
import type { PublishedStory } from '../src/assist-urban/story'

function story(id: string, themes?: string[]): PublishedStory {
  return {
    id,
    ts: '2026-12-18T00:00:00.000Z',
    lang: 'it',
    dz: 'beirut',
    text: 'Testo',
    media: [],
    geo: null,
    comparative: false,
    author_pseudonym: 'anon_x',
    scrubbed_terms: 0,
    ...(themes ? { themes } : {}),
  } as unknown as PublishedStory
}

describe('narrator-entered dominant themes', () => {
  it('suggests and normalizes the five Beirut themes', () => {
    const suggestions = suggestedThemesForZone('beirut')
    expect(suggestions.map((theme) => theme.it)).toEqual([
      'varco aperto, chiuso, informale',
      'varco che conosce solo chi ha abitato lì',
      'scala della scheda: locale, nazionale, regionale',
      'attività in “parking mode”',
      'confine che passa sopra la testa, come il drone a Manara',
    ])
    expect(suggestedThemesForZone('scicli')).toEqual([])
    expect(normalizeStoryTheme('  Varco aperto, chiuso, informale ', suggestions)).toBe('varco_aperto_chiuso_informale')
    expect(normalizeStoryTheme('Acqua potabile', suggestions)).toBe('Acqua potabile')
    expect(normalizeStoryTheme('x', suggestions)).toBeNull()
    expect(themeLabel('parking_mode', 'en', suggestions)).toBe('activity in “parking mode”')
    expect(themeLabel('Acqua potabile', 'it', suggestions)).toBe('Acqua potabile')
  })

  it('declares Napoli Est active and curated by Danilo Capasso; Beirut/Damasco remain closed', () => {
    const beirut = SEED_ZONES.find((zone) => zone.id === 'beirut')!
    expect(beirut.status).toBe('active')
    expect(beirut.closed).toBe(true)
    expect(beirut.curator?.it).toContain('Lorenzo Trombetta')
    expect(beirut.suggestedThemes).toEqual(suggestedThemesForZone('beirut').map((theme) => theme.id))
    expect(SEED_ZONES.find((zone) => zone.id === 'scicli')?.status).toBe('coming')
    expect(SEED_ZONES.find((zone) => zone.id === 'napoli_est')?.status).toBe('active')
    expect(SEED_ZONES.find((zone) => zone.id === 'napoli_est')?.curator?.it).toContain('Danilo Capasso')
    expect(Object.keys(PILOT_STORY_THEMES)).toHaveLength(10)
  })

  it('stores sanitized, deduplicated themes and translation review status on the story', async () => {
    const out = await publishStory({
      text: 'Testo originale.',
      dz: 'beirut',
      themes: ['varco_aperto_chiuso_informale', 'Varco aperto, chiuso, informale', 'Acqua potabile', 'mario@example.com', '', 'x'],
      translations: { en: 'English', ar: 'عربي' },
      translations_status: { en: 'unreviewed', ar: 'bogus', it: 'reviewed' },
    }, { geo_mode: 'none', allow_dispatch: true })
    expect(out.story.themes).toEqual(['varco_aperto_chiuso_informale', 'Acqua potabile'])
    expect(out.story.translations_status).toEqual({ en: 'unreviewed', it: 'reviewed' })
    expect(out.story.scrubbed_terms).toBeGreaterThanOrEqual(1)
  })

  it('uses a shared pseudonym for the same anonymous author reference', async () => {
    const a = await publishStory({ text: 'Uno', dz: 'beirut', note_id: 'doc_varchi' }, { geo_mode: 'none', allow_dispatch: true })
    const b = await publishStory({ text: 'Due', dz: 'beirut', note_id: 'doc_varchi' }, { geo_mode: 'none', allow_dispatch: true })
    expect(a.story.author_pseudonym).toBe(b.story.author_pseudonym)
  })

  it('filters and counts stories by their authored themes', () => {
    const stories = [story('st_a', ['parking_mode']), story('st_b', ['Acqua potabile']), story('st_c')]
    const options = allThemeOptions(stories, suggestedThemesForZone('beirut'))
    expect(options.some((theme) => theme.id === 'Acqua potabile')).toBe(true)
    expect(filterStoriesByThemes(stories, { ...emptyThemeFilters(), themeIds: ['parking_mode'] }).map((item) => item.id)).toEqual(['st_a'])
    expect(filterStoriesByThemes(stories, { ...emptyThemeFilters(), untagged: true }).map((item) => item.id)).toEqual(['st_c'])
    expect(filterStoriesByThemes(stories, { ...emptyThemeFilters(), text: 'acqua' }).map((item) => item.id)).toEqual(['st_b'])
    const counts = themeCounts(stories, options)
    expect(counts.parking_mode).toBe(1)
    expect(counts['Acqua potabile']).toBe(1)
    expect(counts.__untagged).toBe(1)
  })
})
