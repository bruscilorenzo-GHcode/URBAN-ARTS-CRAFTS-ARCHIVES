/** Customizable dramaturgical socio-political taxonomy for the version archive.
 *
 *  Categories are editable and stored locally (no account, no rewrite of the
 *  published story record); assignments mark stories in the archive filters.
 *  Default categories start from the journalist brief's regimes and relations. */

import type { PublishedStory } from './story.js'

export interface TaxonomyCategory {
  id: string
  labelIt: string
  labelEn: string
  color: string
  builtin?: boolean
}

export type CategoryAssignments = Record<string, string[]>

export interface ArchiveFilters {
  text: string
  categoryIds: string[]
  untagged: boolean
  mediaKind: '' | 'image' | 'video' | 'audio' | 'text'
  geo: '' | 'geo' | 'nogeo'
  lang: string
}

export const CATEGORIES_KEY = 'assist-urban.taxonomy.categories.v1'
export const ASSIGNMENTS_KEY = 'assist-urban.taxonomy.assignments.v1'

type Store = Pick<Storage, 'getItem' | 'setItem'>

export const DEFAULT_CATEGORIES: TaxonomyCategory[] = [
  { id: 'documented', labelIt: 'Fatto documentato', labelEn: 'Documented fact', color: '#2f7d6e', builtin: true },
  { id: 'official', labelIt: 'Versione ufficiale', labelEn: 'Official version', color: '#3b6ea5', builtin: true },
  { id: 'testimony', labelIt: 'Testimonianza', labelEn: 'Testimony', color: '#b2792b', builtin: true },
  { id: 'contradiction', labelIt: 'Contraddizione', labelEn: 'Contradiction', color: '#b24a2f', builtin: true },
  { id: 'reuse', labelIt: 'Riùso / attribuzione', labelEn: 'Reuse / attribution', color: '#7a5aa6', builtin: true },
  { id: 'silence', labelIt: 'Silenzio narrativo', labelEn: 'Narrative silence', color: '#6a665c', builtin: true },
  { id: 'security', labelIt: 'Accesso e sicurezza', labelEn: 'Access & safety', color: '#a14a6a', builtin: true },
  { id: 'cooperation', labelIt: 'Cooperazione', labelEn: 'Cooperation', color: '#4c7a3a', builtin: true },
]

const ID_RE = /^[a-z0-9][a-z0-9_-]{1,47}$/
const COLOR_RE = /^#[0-9a-f]{6}$/i

export function defaultCategories(): TaxonomyCategory[] {
  return DEFAULT_CATEGORIES.map((category) => ({ ...category }))
}

export function makeCategoryId(label: string): string {
  const slug = label
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 28) || 'cat'
  const bytes = new Uint8Array(2)
  if (typeof crypto !== 'undefined' && 'getRandomValues' in crypto) crypto.getRandomValues(bytes)
  else for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256)
  return `cat_${slug}_${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`
}

export function sanitizeCategory(raw: unknown): TaxonomyCategory | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Record<string, unknown>
  const id = typeof value.id === 'string' && ID_RE.test(value.id) ? value.id : null
  const labelIt = typeof value.labelIt === 'string' ? value.labelIt.trim().slice(0, 60) : ''
  const labelEn = typeof value.labelEn === 'string' ? value.labelEn.trim().slice(0, 60) : ''
  const color = typeof value.color === 'string' && COLOR_RE.test(value.color) ? value.color.toLowerCase() : ''
  if (!labelIt && !labelEn) return null
  const fallbackLabel = labelIt || labelEn
  return {
    id: id ?? makeCategoryId(fallbackLabel),
    labelIt: labelIt || fallbackLabel,
    labelEn: labelEn || fallbackLabel,
    color: color || '#6a665c',
    ...(value.builtin === true ? { builtin: true } : {}),
  }
}

export function categoryLabel(category: TaxonomyCategory, lang: 'it' | 'en'): string {
  const primary = lang === 'en' ? category.labelEn : category.labelIt
  return primary.trim() || category.labelIt.trim() || category.labelEn.trim()
}

export function loadCategories(storage: Store | null | undefined): TaxonomyCategory[] {
  if (!storage) return defaultCategories()
  try {
    const raw = storage.getItem(CATEGORIES_KEY)
    if (!raw) return defaultCategories()
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return defaultCategories()
    const categories = parsed.map(sanitizeCategory).filter((category): category is TaxonomyCategory => !!category)
    return categories
  } catch {
    return defaultCategories()
  }
}

export function saveCategories(categories: TaxonomyCategory[], storage: Store | null | undefined): void {
  if (!storage) return
  try {
    storage.setItem(CATEGORIES_KEY, JSON.stringify(categories))
  } catch {
    // Storage unavailable: taxonomy works in-session.
  }
}

export function loadAssignments(storage: Store | null | undefined): CategoryAssignments {
  if (!storage) return {}
  try {
    const raw = storage.getItem(ASSIGNMENTS_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const out: CategoryAssignments = {}
    for (const [storyId, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!Array.isArray(value)) continue
      const ids = [...new Set(value.filter((id): id is string => typeof id === 'string' && ID_RE.test(id)))]
      if (ids.length > 0) out[storyId] = ids
    }
    return out
  } catch {
    return {}
  }
}

export function saveAssignments(assignments: CategoryAssignments, storage: Store | null | undefined): void {
  if (!storage) return
  try {
    storage.setItem(ASSIGNMENTS_KEY, JSON.stringify(assignments))
  } catch {
    // Storage unavailable: assignments work in-session.
  }
}

export function toggleAssignment(assignments: CategoryAssignments, storyId: string, categoryId: string): CategoryAssignments {
  const current = assignments[storyId] ?? []
  const next = current.includes(categoryId)
    ? current.filter((id) => id !== categoryId)
    : [...current, categoryId]
  const copy = { ...assignments }
  if (next.length > 0) copy[storyId] = next
  else delete copy[storyId]
  return copy
}

export function removeCategoryFromAssignments(assignments: CategoryAssignments, categoryId: string): CategoryAssignments {
  const out: CategoryAssignments = {}
  for (const [storyId, ids] of Object.entries(assignments)) {
    const next = ids.filter((id) => id !== categoryId)
    if (next.length > 0) out[storyId] = next
  }
  return out
}

export function emptyArchiveFilters(): ArchiveFilters {
  return { text: '', categoryIds: [], untagged: false, mediaKind: '', geo: '', lang: '' }
}

export function filterStories(
  stories: PublishedStory[],
  filters: ArchiveFilters,
  assignments: CategoryAssignments,
): PublishedStory[] {
  const text = filters.text.trim().toLowerCase()
  const activeCategories = new Set(filters.categoryIds)
  return stories.filter((story) => {
    const assigned = assignments[story.id] ?? []
    if (activeCategories.size > 0 && !assigned.some((id) => activeCategories.has(id))) return false
    if (filters.untagged && assigned.length > 0) return false
    if (filters.mediaKind && !story.media.some((media) => media.kind === filters.mediaKind)) return false
    if (filters.geo === 'geo' && !story.geo) return false
    if (filters.geo === 'nogeo' && story.geo) return false
    if (filters.lang && story.lang !== filters.lang) return false
    if (text) {
      const translations = story.translations ? Object.values(story.translations).join(' ') : ''
      const haystack = `${story.text} ${translations} ${story.author_pseudonym} ${story.area ?? ''}`.toLowerCase()
      if (!haystack.includes(text)) return false
    }
    return true
  })
}

export function categoryCounts(
  stories: PublishedStory[],
  assignments: CategoryAssignments,
  categories: TaxonomyCategory[],
): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const category of categories) {
    counts[category.id] = stories.filter((story) => (assignments[story.id] ?? []).includes(category.id)).length
  }
  counts.__untagged = stories.filter((story) => (assignments[story.id] ?? []).length === 0).length
  return counts
}
