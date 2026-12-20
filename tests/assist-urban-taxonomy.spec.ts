import { describe, expect, it } from 'vitest'
import {
  ASSIGNMENTS_KEY,
  CATEGORIES_KEY,
  categoryCounts,
  categoryLabel,
  defaultCategories,
  emptyArchiveFilters,
  filterStories,
  loadAssignments,
  loadCategories,
  makeCategoryId,
  removeCategoryFromAssignments,
  sanitizeCategory,
  saveAssignments,
  saveCategories,
  toggleAssignment,
} from '../src/assist-urban/taxonomy'
import type { PublishedStory } from '../src/assist-urban/story'

function store(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial))
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => { map.set(key, value) },
  }
}

function story(overrides: Partial<PublishedStory> = {}): PublishedStory {
  return {
    id: `st_${Math.random().toString(16).slice(2, 10)}`,
    ts: '2026-12-18T00:00:00.000Z',
    lang: 'it',
    dz: 'beirut',
    text: 'Testo della versione',
    media: [],
    geo: null,
    comparative: false,
    author_pseudonym: 'anon_1',
    scrubbed_terms: 0,
    ...overrides,
  } as PublishedStory
}

describe('taxonomy categories and assignments', () => {
  it('ships editable socio-political defaults from the brief', () => {
    const defaults = defaultCategories()
    expect(defaults.map((category) => category.id)).toEqual(expect.arrayContaining(['documented', 'official', 'testimony', 'contradiction', 'reuse', 'silence', 'security', 'cooperation']))
    for (const category of defaults) {
      expect(category.labelIt).toBeTruthy()
      expect(category.labelEn).toBeTruthy()
      expect(category.color).toMatch(/^#[0-9a-f]{6}$/i)
    }
    expect(new Set(defaults.map((category) => category.id)).size).toBe(defaults.length)
  })

  it('sanitizes custom categories and generates unique ids', () => {
    const id = makeCategoryId('Memoria contesa')
    expect(id).toMatch(/^cat_memoria_contesa_[a-f0-9]{4}$/)
    const cleaned = sanitizeCategory({ labelIt: '  Comunità  ', labelEn: '', color: 'BAD' })
    expect(cleaned).toMatchObject({ labelIt: 'Comunità', labelEn: 'Comunità', color: '#6a665c' })
    expect(sanitizeCategory({ labelIt: '   ', labelEn: '   ' })).toBeNull()
    expect(sanitizeCategory(null)).toBeNull()
  })

  it('persists categories and assignments and validates malformed storage', () => {
    const fake = store()
    const custom = [{ id: 'cat_memoria', labelIt: 'Memoria', labelEn: 'Memory', color: '#112233' }]
    saveCategories(custom, fake)
    expect(JSON.parse(fake.map.get(CATEGORIES_KEY)!)).toEqual(custom)
    expect(loadCategories(fake)).toEqual(custom)
    expect(loadCategories(store({ [CATEGORIES_KEY]: 'not json' })).length).toBeGreaterThan(0)
    expect(loadCategories(null).length).toBeGreaterThan(0)

    const assignments = { st_1: ['cat_memoria', 'bad id!'], st_2: [] as string[] }
    fake.setItem(ASSIGNMENTS_KEY, JSON.stringify(assignments))
    expect(loadAssignments(fake)).toEqual({ st_1: ['cat_memoria'] })
    saveAssignments({ st_3: ['documented'] }, fake)
    expect(loadAssignments(fake)).toEqual({ st_3: ['documented'] })
  })

  it('toggles assignments and cleans them when a category is removed', () => {
    let assignments = toggleAssignment({}, 'st_1', 'documented')
    expect(assignments).toEqual({ st_1: ['documented'] })
    assignments = toggleAssignment(assignments, 'st_1', 'testimony')
    expect(assignments.st_1).toEqual(['documented', 'testimony'])
    assignments = toggleAssignment(assignments, 'st_1', 'documented')
    expect(assignments.st_1).toEqual(['testimony'])
    expect(removeCategoryFromAssignments(assignments, 'testimony')).toEqual({})
  })

  it('labels fall back to the available language', () => {
    expect(categoryLabel({ id: 'x', labelIt: '', labelEn: 'Memory', color: '#000000' }, 'it')).toBe('Memory')
    expect(categoryLabel({ id: 'x', labelIt: 'Memoria', labelEn: '', color: '#000000' }, 'en')).toBe('Memoria')
  })
})

describe('archive filters over the customizable taxonomy', () => {
  const stories = [
    story({ id: 'st_a', text: 'Prima versione sul porto', lang: 'it', media: [{ id: 'm'.repeat(18), kind: 'image', size: 1 }], geo: { index: 'gr_r8_33.89_35.50', res: 8 }, translations: { en: 'First version about the port' } }),
    story({ id: 'st_b', text: 'Testimonianza dal quartiere', lang: 'fr', media: [], geo: null }),
    story({ id: 'st_c', text: 'Silenzio sui media locali', lang: 'it', geo: { index: 'gr_r7_33.90_35.51', res: 7 } }),
  ]
  const assignments = { st_a: ['documented'], st_b: ['testimony'], st_c: [] }
  const categories = defaultCategories()

  it('filters by category (OR), untagged, text including translations, media, geo and language', () => {
    expect(filterStories(stories, { ...emptyArchiveFilters(), categoryIds: ['documented'] }, assignments).map((item) => item.id)).toEqual(['st_a'])
    expect(filterStories(stories, { ...emptyArchiveFilters(), categoryIds: ['documented', 'testimony'] }, assignments).map((item) => item.id)).toEqual(['st_a', 'st_b'])
    expect(filterStories(stories, { ...emptyArchiveFilters(), untagged: true }, assignments).map((item) => item.id)).toEqual(['st_c'])
    expect(filterStories(stories, { ...emptyArchiveFilters(), text: 'port' }, assignments).map((item) => item.id)).toEqual(['st_a'])
    expect(filterStories(stories, { ...emptyArchiveFilters(), mediaKind: 'image' }, assignments).map((item) => item.id)).toEqual(['st_a'])
    expect(filterStories(stories, { ...emptyArchiveFilters(), geo: 'geo' }, assignments).map((item) => item.id)).toEqual(['st_a', 'st_c'])
    expect(filterStories(stories, { ...emptyArchiveFilters(), geo: 'nogeo' }, assignments).map((item) => item.id)).toEqual(['st_b'])
    expect(filterStories(stories, { ...emptyArchiveFilters(), lang: 'it' }, assignments).map((item) => item.id)).toEqual(['st_a', 'st_c'])
  })

  it('counts assignments and untagged stories per category', () => {
    const counts = categoryCounts(stories, assignments, categories)
    expect(counts.documented).toBe(1)
    expect(counts.testimony).toBe(1)
    expect(counts.silence).toBe(0)
    expect(counts.__untagged).toBe(1)
  })
})
