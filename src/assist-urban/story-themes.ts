/** Dominant themes: suggested per project, entered by the narrator, stored on
 *  the published story and used by the archive filters. Suggested themes map
 *  to stable ids; free text entered by a narrator stays verbatim (trimmed). */

import type { UiLang } from './i18n'
import { BEIRUT_THEMES, DAMASCUS_THEMES } from '../core/packs/seeds.js'
import type { PublishedStory } from './story.js'

export interface SuggestedTheme {
  id: string
  it: string
  en: string
}

export const BEIRUT_SUGGESTED_THEMES: SuggestedTheme[] = BEIRUT_THEMES.map((theme) => ({
  id: theme.id,
  it: theme.label.it,
  en: theme.label.en,
}))

export const DAMASCUS_SUGGESTED_THEMES: SuggestedTheme[] = DAMASCUS_THEMES.map((theme) => ({
  id: theme.id,
  it: theme.label.it,
  en: theme.label.en,
}))

export const ALL_SUGGESTED_THEMES: SuggestedTheme[] = [...BEIRUT_SUGGESTED_THEMES, ...DAMASCUS_SUGGESTED_THEMES]

export function findSuggestedTheme(id: string): SuggestedTheme | undefined {
  return ALL_SUGGESTED_THEMES.find((theme) => theme.id === id)
}

export const MAX_STORY_THEMES = 8

export function suggestedThemesForZone(zoneId: string): SuggestedTheme[] {
  if (zoneId === 'beirut') return BEIRUT_SUGGESTED_THEMES
  if (zoneId === 'damasco') return DAMASCUS_SUGGESTED_THEMES
  return []
}

function fold(value: string): string {
  return value.trim().toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ')
}

export function matchSuggestedTheme(value: string, suggestions: SuggestedTheme[] = ALL_SUGGESTED_THEMES): SuggestedTheme | null {
  const folded = fold(value)
  if (!folded) return null
  return suggestions.find((theme) => fold(theme.id) === folded || fold(theme.it) === folded || fold(theme.en) === folded) ?? null
}

export function normalizeStoryTheme(raw: unknown, suggestions: SuggestedTheme[] = ALL_SUGGESTED_THEMES): string | null {
  if (typeof raw !== 'string') return null
  const clean = raw.replace(/\s+/g, ' ').trim().slice(0, 60)
  if (clean.length < 2) return null
  const suggested = matchSuggestedTheme(clean, suggestions)
  return suggested ? suggested.id : clean
}

export function themeLabel(value: string, ui: UiLang, suggestions: SuggestedTheme[] = ALL_SUGGESTED_THEMES): string {
  const suggested = matchSuggestedTheme(value, suggestions)
  if (suggested) return ui === 'en' ? suggested.en : suggested.it
  return value
}

export function allThemeOptions(stories: PublishedStory[], suggestions: SuggestedTheme[]): SuggestedTheme[] {
  const options = suggestions.map((theme) => ({ ...theme }))
  const seen = new Set(options.map((theme) =>fold(theme.id)))
  for (const story of stories) {
    for (const value of story.themes ?? []) {
      const key = fold(value)
      if (!key || seen.has(key)) continue
      seen.add(key)
      options.push({ id: value, it: value, en: value })
    }
  }
  return options
}

export interface ThemeFilters {
  text: string
  chapter: string
  themeIds: string[]
  untagged: boolean
  mediaKind: '' | 'image' | 'video' | 'audio' | 'text'
  geo: '' | 'geo' | 'nogeo'
  lang: string
}

export function emptyThemeFilters(): ThemeFilters {
  return { text: '', chapter: '', themeIds: [], untagged: false, mediaKind: '', geo: '', lang: '' }
}

export function filterStoriesByThemes(stories: PublishedStory[], filters: ThemeFilters): PublishedStory[] {
  const text = filters.text.trim().toLowerCase()
  const active = new Set(filters.themeIds)
  return stories.filter((story) => {
    const themes = story.themes ?? []
    if (filters.chapter && story.chapter !== filters.chapter) return false
    if (active.size > 0 && !themes.some((theme) => active.has(theme))) return false
    if (filters.untagged && themes.length > 0) return false
    if (filters.mediaKind && !story.media.some((media) => media.kind === filters.mediaKind)) return false
    if (filters.geo === 'geo' && !story.geo) return false
    if (filters.geo === 'nogeo' && story.geo) return false
    if (filters.lang && story.lang !== filters.lang) return false
    if (text) {
      const translations = story.translations ? Object.values(story.translations).join(' ') : ''
      const haystack = `${story.text} ${translations} ${story.area ?? ''} ${story.chapter ?? ''} ${themes.join(' ')} ${story.author_pseudonym}`.toLowerCase()
      if (!haystack.includes(text)) return false
    }
    return true
  })
}

export function themeCounts(stories: PublishedStory[], options: SuggestedTheme[]): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const option of options) {
    counts[option.id] = stories.filter((story) => (story.themes ?? []).includes(option.id)).length
  }
  counts.__untagged = stories.filter((story) => (story.themes ?? []).length === 0).length
  return counts
}
