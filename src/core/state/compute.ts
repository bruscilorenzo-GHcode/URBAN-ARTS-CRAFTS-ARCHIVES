/** The State engine. Pure, deterministic, server-side: stories in, weighted
 *  corpus + fabric + template explanation out. The corpus is NEVER filtered
 *  destructively — non-matching stories stay as attenuated context. */

import type { Lang } from '../types.js'
import type { CalendarSnapshot, EventInstance } from '../calendar/types.js'
import { resolveInstance } from '../calendar/recurrence.js'
import type { ProjectPack, ThemeDefinition } from '../packs/types.js'
import { haversineMeters, pointFromCell, storyDay } from './geo.js'
import { explainEdge, explainState } from './explain.js'
import {
  buildTextIndex,
  documentFrequencyFor,
  matchText,
  matchTheme,
  type StoryTextIndex,
  type TextMatch,
} from './text.js'
import {
  RELATION_TYPES,
  type Coverage,
  type FabricEdge,
  type FabricNode,
  type FabricZone,
  type Query,
  type RelationType,
  type ResolvedFilter,
  type State,
  type ThemeSuggestion,
} from './types.js'

export interface StateStory {
  id: string
  text: string
  ts: string
  lang: string
  dz: string | null
  geo: { index: string; res: number } | null
  author_pseudonym: string
  media: Array<{ kind: string; caption?: string; timeline?: string }>
  /** Sub-area/place label entered by the narrator. */
  area?: string
  /** Dominant themes entered by the narrator (suggested ids or free text). */
  themes?: string[]
}

export interface ComputeInput {
  stories: StateStory[]
  pack: ProjectPack
  calendar: CalendarSnapshot
  query: Query
  options?: { lang?: Lang; dzId?: string; now?: Date }
}

const SPARSE_THRESHOLD = 5
const MAX_EDGES = 240
const MAX_EDGES_PER_NODE = 8

function isoDay(value: string | undefined): string | null {
  if (!value) return null
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!match) return null
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
  return Number.isNaN(date.getTime()) ? null : match[0]!
}

function activeThemeId(query: Query): string | undefined {
  return query.kind === 'theme' ? query.themeId : query.kind === 'free' ? query.themeId : undefined
}

function activeText(query: Query): string {
  if (query.kind === 'search') return query.text.trim()
  if (query.kind === 'free') return (query.text ?? '').trim()
  return ''
}

function activeEventId(query: Query): string | undefined {
  return query.kind === 'event' ? query.eventId : query.kind === 'free' ? query.eventId : undefined
}

const SEMANTIC_MIN = 0.09

function storyPlaceLabel(story: StateStory): string {
  const area = typeof story.area === 'string' ? story.area.trim() : ''
  if (area) return area.slice(0, 60)
  const lines = story.text.split('\n').map((line) => line.trim()).filter(Boolean)
  for (const line of lines) {
    if (/^\d+[.)]\s/.test(line)) continue
    const parts = line.split(',').map((part) => part.trim()).filter(Boolean)
    if (parts.length >= 2 && line.length <= 200) {
      const place = parts.slice(1, 3).join(', ').replace(/[.;]+$/, '').trim()
      if (place) return place.slice(0, 60)
    }
    if (line.length >= 3) return line.slice(0, 48)
  }
  return story.id.slice(0, 12)
}

function foldTheme(value: string): string {
  return value.trim().toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ')
}

function sharedAuthoredThemes(left: StateStory, right: StateStory): string[] {
  const rightSet = new Set((right.themes ?? []).map(foldTheme).filter(Boolean))
  const seen = new Set<string>()
  const out: string[] = []
  for (const value of left.themes ?? []) {
    const key = foldTheme(value)
    if (!key || !rightSet.has(key) || seen.has(key)) continue
    seen.add(key)
    out.push(value.trim())
  }
  return out
}

const AREA_STOPWORDS = new Set(['the', 'and', 'del', 'della', 'dei', 'degli', 'delle', 'di', 'da', 'in', 'a', 'e', 'il', 'lo', 'la', 'le', 'i', 'gli', 'un', 'una', 'of', 'near', 'via'])

function areaTokens(value: string): Set<string> {
  return new Set(value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9]+/)
    .map((token) => token.trim())
    .filter((token) => token.length >= 4 && !AREA_STOPWORDS.has(token)))
}

function areasOverlap(left: string, right: string): boolean {
  if (!left || !right) return false
  if (left.trim().toLowerCase() === right.trim().toLowerCase()) return true
  const a = areaTokens(left)
  for (const token of areaTokens(right)) if (a.has(token)) return true
  return false
}

function semanticSimilarity(
  left: StoryTextIndex,
  right: StoryTextIndex,
  frequency: Map<string, number>,
  corpusSize: number,
): number {
  if (left.tokens.size === 0 || right.tokens.size === 0) return 0
  const weight = (token: string): number => {
    const df = frequency.get(token) ?? 0
    return Math.log((corpusSize + 1) / (df + 1)) + 1
  }
  let dot = 0
  let leftNorm = 0
  let rightNorm = 0
  for (const token of left.tokens) {
    const w = weight(token)
    leftNorm += w * w
    if (right.tokens.has(token)) dot += w * weight(token)
  }
  for (const token of right.tokens) {
    const w = weight(token)
    rightNorm += w * w
  }
  return dot / Math.sqrt(leftNorm * rightNorm || 1)
}

function requestedYear(query: Query, calendar: CalendarSnapshot): number | undefined {
  if (query.kind === 'event') return query.year ?? calendar.year
  if (query.kind === 'free') return query.year ?? calendar.year
  return calendar.year
}

function resolveEvent(calendar: CalendarSnapshot, eventId: string, year: number): EventInstance | null {
  const fromSnapshot = calendar.instances.find((instance) => instance.templateId === eventId && instance.year === year)
  if (fromSnapshot) return fromSnapshot
  const template = calendar.templates.find((candidate) => candidate.id === eventId)
  return template ? resolveInstance(template, year) : null
}

function themeVocabulary(theme: ThemeDefinition): string[] {
  return [...theme.categories, ...theme.keywords]
}

function localizedTheme(theme: ThemeDefinition | undefined, lang: Lang): string {
  if (!theme) return ''
  return lang === 'en' ? theme.label.en : theme.label.it
}

interface Detail {
  story: StateStory
  index: StoryTextIndex
  point: [number, number] | null
  cell: string | null
  day: string | null
  themeScores: Map<string, { score: number; matched: string[] }>
  text: TextMatch
  qualify: boolean
  weight: number
  matchedTerms: string[]
}

export function computeState(input: ComputeInput): State {
  const { stories, pack, calendar, query } = input
  const lang: Lang = input.options?.lang ?? 'it'
  const dzId = input.options?.dzId ?? pack.territoryId
  const now = input.options?.now ?? new Date()

  const themeId = activeThemeId(query)
  const theme = themeId ? pack.themes.find((candidate) => candidate.id === themeId) : undefined
  const themeActive = !!theme
  const text = activeText(query)
  const textActive = text.length > 0
  const eventId = activeEventId(query)
  const event = eventId ? resolveEvent(calendar, eventId, requestedYear(query, calendar) ?? calendar.year) : null

  const notes: string[] = []
  notes.push(lang === 'en'
    ? 'lexical + entity fallback + local lexical-semantic similarity; captions and timelines included, audio transcriptions excluded'
    : 'fallback lessicale + entità + somiglianza semantica locale; didascalie e timeline incluse, trascrizioni audio escluse')
  if (themeId && !theme) notes.push(lang === 'en' ? `theme ${themeId} not declared in this pack` : `tema ${themeId} non dichiarato in questo pack`)
  if (eventId && !event) notes.push(lang === 'en' ? `event ${eventId} not in this territory calendar` : `evento ${eventId} non nel calendario di questo territorio`)

  const explicitFrom = query.kind === 'free' ? isoDay(query.from) : null
  const explicitTo = query.kind === 'free' ? isoDay(query.to) : null
  const eventFrom = event && event.from ? event.from : null
  const eventTo = event && event.to ? event.to : null
  const fromCandidates = [eventFrom, explicitFrom].filter((value): value is string => !!value)
  const toCandidates = [eventTo, explicitTo].filter((value): value is string => !!value)
  const windowFrom = fromCandidates.length ? fromCandidates.sort().at(-1)! : null
  const windowTo = toCandidates.length ? toCandidates.sort()[0]! : null
  const window = windowFrom || windowTo
    ? { from: windowFrom ?? '0000-01-01', to: windowTo ?? '9999-12-31' }
    : undefined

  const indexes = stories.map((story) => buildTextIndex([
    story.text,
    ...story.media.map((media) => media.caption),
    ...story.media.map((media) => media.timeline),
  ]))
  const documentFrequency = documentFrequencyFor(indexes)
  const corpusSize = Math.max(1, stories.length)

  const details: Detail[] = stories.map((story, position) => {
    const index = indexes[position]!
    const themeScores = new Map<string, { score: number; matched: string[] }>()
    const authoredThemes = new Set((story.themes ?? []).map(foldTheme).filter(Boolean))
    for (const candidate of pack.themes) {
      const textMatch = matchTheme(themeVocabulary(candidate), index)
      const authored = authoredThemes.has(foldTheme(candidate.id))
        || authoredThemes.has(foldTheme(candidate.label.it))
        || authoredThemes.has(foldTheme(candidate.label.en))
      themeScores.set(candidate.id, authored
        ? { score: Math.max(1, textMatch.score), matched: [...new Set([...textMatch.matched, candidate.label[lang]])] }
        : textMatch)
    }
    const textMatch = textActive ? matchText(text, index, documentFrequency, corpusSize) : { score: 1, matched: [] }
    const activeThemeMatch = themeActive ? themeScores.get(theme.id) ?? { score: 0, matched: [] } : { score: 1, matched: [] }
    const day = storyDay(story.ts)
    const timeScore = window ? (day && day >= window.from && day <= window.to ? 1 : 0) : 1
    const qualify = (!textActive || textMatch.score > 0)
      && (!themeActive || activeThemeMatch.score > 0)
      && (!window || timeScore > 0)
    const partial = 0.5 * textMatch.score + 0.3 * activeThemeMatch.score + 0.2 * timeScore
    const weight = stories.length === 0
      ? 0
      : !themeActive && !textActive && !window
        ? 1
        : qualify
          ? 0.45 + 0.55 * partial
          : Math.min(0.2, 0.04 + 0.16 * partial)
    const matchedTerms = themeActive
      ? [...new Set([...activeThemeMatch.matched, ...textMatch.matched])]
      : [...new Set(textMatch.matched)]
    return {
      story,
      index,
      point: pointFromCell(story.geo?.index),
      cell: story.geo?.index ?? null,
      day,
      themeScores,
      text: textMatch,
      qualify,
      weight,
      matchedTerms,
    }
  })

  const matched = details.filter((detail) => detail.qualify).length
  const total = stories.length
  const sparse = matched < SPARSE_THRESHOLD

  const nodeByStory = new Map<string, FabricNode>()
  for (const detail of details) {
    const themeIds = pack.themes
      .filter((candidate) => (detail.themeScores.get(candidate.id)?.score ?? 0) > 0)
      .map((candidate) => candidate.id)
    nodeByStory.set(detail.story.id, {
      storyId: detail.story.id,
      weight: Number(detail.weight.toFixed(3)),
      band: detail.qualify ? 'foreground' : 'context',
      point: detail.point,
      cell: detail.cell,
      ts: detail.story.ts || null,
      lang: detail.story.lang || null,
      author: detail.story.author_pseudonym,
      mediaKinds: [...new Set(detail.story.media.map((media) => media.kind))],
      themeIds,
      matchedTerms: detail.matchedTerms.slice(0, 8),
      excerpt: detail.story.text.slice(0, 140),
      label: storyPlaceLabel(detail.story),
      noGeo: detail.point === null,
    })
  }

  const nodes = [...nodeByStory.values()].sort((a, b) => {
    if (a.band !== b.band) return a.band === 'foreground' ? -1 : 1
    return b.weight - a.weight || a.storyId.localeCompare(b.storyId)
  })

  const themesById = new Map(pack.themes.map((candidate) => [candidate.id, candidate]))
  const relationCounts = new Map<RelationType, number>()
  const candidates: FabricEdge[] = []
  for (let i = 0; i < details.length; i += 1) {
    for (let j = i + 1; j < details.length; j += 1) {
      const left = details[i]!
      const right = details[j]!
      const band = left.qualify && right.qualify ? 'foreground' : 'context'
      const add = (type: RelationType, weight: number, explanation: string) => {
        if (weight < 0.15) return
        relationCounts.set(type, (relationCounts.get(type) ?? 0) + 1)
        candidates.push({
          id: `${type}:${left.story.id}:${right.story.id}`,
          from: left.story.id,
          to: right.story.id,
          type,
          weight: Number(weight.toFixed(3)),
          band,
          explanation,
        })
      }

      if (left.point && right.point) {
        const meters = haversineMeters(left.point, right.point)
        if (meters <= pack.fabric.proximityMeters) {
          const weight = 0.35 + 0.65 * (1 - meters / pack.fabric.proximityMeters)
          add('proximity', weight, explainEdge({ type: 'proximity', meters, radiusM: pack.fabric.proximityMeters }, lang))
        }
      }
      const leftArea = left.story.area?.trim() ?? ''
      const rightArea = right.story.area?.trim() ?? ''
      const sameArea = leftArea.length > 1 && rightArea.length > 1 && areasOverlap(leftArea, rightArea)
      if (left.cell && right.cell && left.cell === right.cell) {
        add('place', 0.9, explainEdge({ type: 'place', cell: left.cell, ...(sameArea ? { place: leftArea } : {}) }, lang))
      } else if (sameArea) {
        add('place', 0.85, explainEdge({ type: 'place', place: leftArea }, lang))
      }
      const sharedTerms = [...left.index.tokens].filter((token) => right.index.tokens.has(token))
      const sharedEntities = [...left.index.entities].filter((entity) => right.index.entities.has(entity))
      if (sharedTerms.length >= 2 || sharedEntities.length >= 1) {
        const weight = Math.min(0.85, 0.28 + Math.log1p(sharedTerms.length) * 0.12 + (sharedEntities.length ? 0.12 : 0))
        add('cooccurrence', weight, explainEdge({ type: 'cooccurrence', sharedTerms: [...sharedEntities, ...sharedTerms].slice(0, 4) }, lang))
      }
      const leftThemes = [...left.themeScores.entries()].filter(([, value]) => value.score > 0).map(([id]) => id)
      const rightThemes = new Set([...right.themeScores.entries()].filter(([, value]) => value.score > 0).map(([id]) => id))
      const sharedThemes = leftThemes.filter((id) => rightThemes.has(id))
      const topicLabels: string[] = []
      const seenTopic = new Set<string>()
      const pushTopic = (label: string) => {
        const key = label.trim().toLowerCase()
        if (!key || seenTopic.has(key)) return
        seenTopic.add(key)
        topicLabels.push(label)
      }
      for (const id of sharedThemes.slice(0, 3)) {
        const label = localizedTheme(themesById.get(id), lang)
        if (label) pushTopic(label)
      }
      for (const authored of sharedAuthoredThemes(left.story, right.story)) {
        const packTheme = pack.themes.find((candidate) =>
          foldTheme(candidate.id) === foldTheme(authored)
          || foldTheme(candidate.label.it) === foldTheme(authored)
          || foldTheme(candidate.label.en) === foldTheme(authored))
        pushTopic(packTheme ? localizedTheme(packTheme, lang) : authored)
      }
      if (topicLabels.length) {
        add('topic', Math.min(1, 0.4 + topicLabels.length * 0.2), explainEdge({ type: 'topic', sharedThemes: topicLabels.slice(0, 4) }, lang))
      }
      const similarity = semanticSimilarity(left.index, right.index, documentFrequency, corpusSize)
      if (similarity >= SEMANTIC_MIN) {
        add('semantic', Math.min(1, 0.3 + similarity), explainEdge({ type: 'semantic', similarity }, lang))
      }
      if (left.story.author_pseudonym && left.story.author_pseudonym === right.story.author_pseudonym) {
        add('author_community', 0.75, explainEdge({ type: 'author_community' }, lang))
      }
    }
  }

  const sorted = candidates.sort((a, b) => b.weight - a.weight || a.id.localeCompare(b.id))
  const queues = new Map<RelationType, FabricEdge[]>()
  for (const edge of sorted) {
    const list = queues.get(edge.type) ?? []
    list.push(edge)
    queues.set(edge.type, list)
  }
  const orderedTypes = [...queues.keys()].sort((a, b) => (queues.get(b)![0]?.weight ?? 0) - (queues.get(a)![0]?.weight ?? 0))
  const perNode = new Map<string, number>()
  const edges: FabricEdge[] = []
  let progress = true
  while (edges.length < MAX_EDGES && progress) {
    progress = false
    for (const type of orderedTypes) {
      const queue = queues.get(type)!
      while (queue.length > 0 && edges.length < MAX_EDGES) {
        const edge = queue.shift()!
        const leftCount = perNode.get(edge.from) ?? 0
        const rightCount = perNode.get(edge.to) ?? 0
        if (leftCount >= MAX_EDGES_PER_NODE || rightCount >= MAX_EDGES_PER_NODE) continue
        edges.push(edge)
        perNode.set(edge.from, leftCount + 1)
        perNode.set(edge.to, rightCount + 1)
        progress = true
        break
      }
      if (edges.length >= MAX_EDGES) break
    }
  }

  const zoneMap = new Map<string, { cell: string; center: [number, number]; count: number; weight: number; labels: string[] }>()
  for (const detail of details) {
    if (!detail.qualify || !detail.point || !detail.cell) continue
    const label = nodeByStory.get(detail.story.id)?.label ?? storyPlaceLabel(detail.story)
    const current = zoneMap.get(detail.cell)
    if (current) {
      current.count += 1
      current.weight = Number(Math.max(current.weight, detail.weight).toFixed(3))
      if (label && !current.labels.includes(label)) current.labels.push(label)
    } else {
      zoneMap.set(detail.cell, {
        cell: detail.cell,
        center: detail.point,
        count: 1,
        weight: Number(detail.weight.toFixed(3)),
        labels: label ? [label] : [],
      })
    }
  }
  const zones: FabricZone[] = [...zoneMap.values()]
    .sort((a, b) => b.count - a.count || b.weight - a.weight)
    .slice(0, 24)
    .map((zone) => {
      const label = zone.labels.slice(0, 2).join(' · ') || (lang === 'en' ? 'Place' : 'Luogo')
      return {
        cell: zone.cell,
        center: zone.center,
        count: zone.count,
        weight: zone.weight,
        label,
        explanation: lang === 'en'
          ? `${zone.count} relevant ${zone.count === 1 ? 'story' : 'stories'} in ${label}`
          : `${zone.count} storie rilevanti in ${label}`,
      }
    })

  const suggestions: ThemeSuggestion[] = []
  if (matched === 0) {
    for (const candidate of pack.themes) {
      if (candidate.id === themeId) continue
      const count = details.filter((detail) => (detail.themeScores.get(candidate.id)?.score ?? 0) > 0).length
      if (count > 0) suggestions.push({ themeId: candidate.id, label: candidate.label, count })
    }
    suggestions.sort((a, b) => b.count - a.count)
    suggestions.splice(3)
  }

  const geoForeground = details.filter((detail) => detail.qualify && detail.point).length
  const degradedReasons: string[] = []
  if (total < SPARSE_THRESHOLD) degradedReasons.push('few_stories')
  if (matched < SPARSE_THRESHOLD) degradedReasons.push('few_foreground')
  if (matched > 0 && geoForeground === 0) degradedReasons.push('no_geo')
  if (matched <= 1) degradedReasons.push('single_story')
  if (edges.length === 0) degradedReasons.push('no_edges')

  const relations = RELATION_TYPES.map((type) => {
    const count = edges.filter((edge) => edge.type === type).length
    return { type, available: count > 0, count }
  })

  const resolvedFilter: ResolvedFilter = {
    places: [...new Set([dzId, pack.territoryId])].filter(Boolean),
    ...(theme ? { categories: [...theme.categories], themeId: theme.id } : {}),
    ...(window ? { timeWindow: window } : {}),
    ...(textActive ? { textMatch: text } : {}),
    radiusM: pack.fabric.proximityMeters,
    matchMode: themeActive || textActive || window ? 'lexical+entities' : 'ordinary',
    ...(event ? { eventId: event.templateId } : {}),
    notes,
  }

  const activeParts = (themeActive ? 1 : 0) + (textActive ? 1 : 0) + (window ? 1 : 0)
  const explanation = explainState({
    lang,
    query,
    themeLabel: localizedTheme(theme, lang),
    event: event ?? undefined,
    window: window && window.from !== '0000-01-01' && window.to !== '9999-12-31' ? window : undefined,
    matched,
    total,
    sparse,
    suggestions,
    activeParts,
  })

  const coverage: Coverage = { matched, total, sparse }

  return {
    query,
    resolvedFilter,
    stories: nodes,
    fabric: {
      modes: ['filaments', 'field'],
      excludedModes: ['weave'],
      nodes,
      edges,
      zones,
      indicators: {
        stories: total,
        foreground: matched,
        context: total - matched,
        edges: edges.length,
        sparse,
        degradedReasons,
      },
      relations,
    },
    explanation,
    coverage,
    suggestions,
    lang,
    computedAt: now.toISOString(),
  }
}

/** Re-exported so callers can declare the lexical mode next to the state. */
export const STATE_MATCH_MODE = 'lexical+entities' as const

export type { StoryTextIndex }
