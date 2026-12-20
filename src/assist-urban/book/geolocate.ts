/** Deterministic, citation-backed geolocation of book excerpts.
 *
 *  A place can only be assigned when its literal toponym (an alias from the
 *  gazetteer) appears in the excerpt. The book's own place index is used as a
 *  disambiguator among places that are actually mentioned, never to invent a
 *  location. When no toponym appears, the caller-provided fallback is used
 *  with low confidence. No external calls, no generative model. */

import { DAMASCUS_BOOK_PLACES, type BookPlaceEntry } from './gazetteer.js'

export interface PlaceMention {
  place: string
  count: number
  firstIndex: number
  quotes: string[]
}

export interface PlaceCandidate {
  place: string
  score: number
  mentions: number
  firstIndex: number
  indexOverlap: number
  overlapPages: number[]
  quotes: string[]
}

export interface BookGeoResult {
  place: string
  confidence: number
  source: 'mention+index' | 'mention' | 'fallback'
  evidence: PlaceCandidate[]
}

export interface BookGeoOptions {
  pages?: number[]
  gazetteer?: BookPlaceEntry[]
  fallback?: string
  fallbackConfidence?: number
}

interface NormalizedText {
  norm: string
  map: number[]
}

function normalizeChar(char: string): string {
  return char
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .replace(/[’‘`´]/g, "'")
}

/** Lowercase, strip diacritics and collapse whitespace while preserving a map
 *  back to original indices so evidence quotes stay literal. */
function normalizeWithMap(text: string): NormalizedText {
  let norm = ''
  const map: number[] = []
  let pendingSpace = false
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]!
    if (/\s/.test(char)) {
      pendingSpace = norm.length > 0
      continue
    }
    if (pendingSpace) {
      norm += ' '
      map.push(index)
      pendingSpace = false
    }
    const normalized = normalizeChar(char)
    for (const piece of normalized) {
      norm += piece
      map.push(index)
    }
  }
  return { norm, map }
}

export function normalizeBookText(text: string): string {
  return normalizeWithMap(text).norm
}

interface RawMatch {
  alias: string
  start: number
  end: number
}

function findAliasMatches(norm: string, alias: string): RawMatch[] {
  const needle = normalizeBookText(alias)
  if (needle.length < 2) return []
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')
  const re = new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'gu')
  const out: RawMatch[] = []
  for (const match of norm.matchAll(re)) {
    const start = match.index ?? 0
    out.push({ alias, start, end: start + match[0].length })
  }
  return out
}

function mergeIntervals(matches: RawMatch[]): RawMatch[] {
  const sorted = [...matches].sort((a, b) => a.start - b.start || b.end - a.end)
  const out: RawMatch[] = []
  for (const match of sorted) {
    const last = out[out.length - 1]
    if (last && match.start < last.end) {
      if (match.end > last.end) last.end = match.end
      continue
    }
    out.push({ ...match })
  }
  return out
}

export function extractPlaceMentions(text: string, gazetteer: BookPlaceEntry[]): PlaceMention[] {
  const { norm, map } = normalizeWithMap(text)
  const mentions: PlaceMention[] = []
  for (const entry of gazetteer) {
    const raw: RawMatch[] = []
    for (const alias of entry.aliases) raw.push(...findAliasMatches(norm, alias))
    const merged = mergeIntervals(raw)
    if (merged.length === 0) continue
    const quotes: string[] = []
    for (const match of merged) {
      const from = map[match.start]
      const to = map[match.end - 1]
      if (from === undefined || to === undefined) continue
      const quote = text.slice(from, to + 1).trim().slice(0, 160)
      if (quote && !quotes.includes(quote)) quotes.push(quote)
    }
    const firstIndex = map[merged[0]!.start] ?? 0
    mentions.push({ place: entry.name, count: merged.length, firstIndex, quotes })
  }
  return mentions
}

export function geolocateBookStory(text: string, options: BookGeoOptions = {}): BookGeoResult {
  const gazetteer = options.gazetteer ?? DAMASCUS_BOOK_PLACES
  const pages = new Set(options.pages ?? [])
  const mentions = extractPlaceMentions(text, gazetteer)
  const byName = new Map(gazetteer.map((entry) => [entry.name, entry]))

  const candidates: PlaceCandidate[] = []
  for (const mention of mentions) {
    const entry = byName.get(mention.place)
    if (!entry) continue
    const overlapPages = entry.pages.filter((page) => pages.has(page))
    const broadFactor = entry.name === 'Damascus' ? 0.2 : entry.specificity === 1 ? 0.72 : 1
    const score = (overlapPages.length * 1.5 + mention.count * 2.0) * broadFactor + entry.specificity * 0.05
    candidates.push({
      place: entry.name,
      score,
      mentions: mention.count,
      firstIndex: mention.firstIndex,
      indexOverlap: overlapPages.length,
      overlapPages,
      quotes: mention.quotes,
    })
  }

  candidates.sort((a, b) =>
    b.score - a.score
    || b.mentions - a.mentions
    || b.indexOverlap - a.indexOverlap
    || a.firstIndex - b.firstIndex
    || a.place.localeCompare(b.place))

  const top = candidates[0]
  if (!top) {
    const fallback = options.fallback ?? 'Damascus'
    return {
      place: fallback,
      confidence: options.fallbackConfidence ?? 0.15,
      source: 'fallback',
      evidence: [],
    }
  }
  const runnerUp = candidates[1]
  const margin = runnerUp ? Math.max(0, top.score - runnerUp.score) : top.score
  const confidence = Math.min(
    0.95,
    0.35
      + (top.indexOverlap > 0 ? 0.2 : 0)
      + Math.min(0.25, top.mentions * 0.05)
      + Math.min(0.15, margin * 0.03),
  )
  return {
    place: top.place,
    confidence: Math.round(confidence * 100) / 100,
    source: top.indexOverlap > 0 ? 'mention+index' : 'mention',
    evidence: candidates.slice(0, 5),
  }
}

export function geolocateDamascusBookStory(
  text: string,
  pages?: number[],
  fallback = 'Damascus',
): BookGeoResult {
  return geolocateBookStory(text, { pages, gazetteer: DAMASCUS_BOOK_PLACES, fallback })
}
