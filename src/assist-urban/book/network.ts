/** Geographic topoi for a Damasco story, used to light up the map as a
 *  small neural network when the story is opened. Only literal mentions from
 *  the book gazetteer are activated; no invented places. */

import type { PublishedStory } from '../story'
import { DAMASCUS_PLACES } from '../map-places'
import { DAMASCUS_BOOK_PLACES } from './gazetteer'
import { extractPlaceMentions } from './geolocate'

export interface ToposNode {
  name: string
  en: string
  ar: string
  lat: number
  lng: number
  mentions: number
  quotes: string[]
  context?: boolean
}

function normalizeName(value: string): string {
  return value.toLowerCase().normalize('NFD').replace(/\p{M}+/gu, '').replace(/\s+/g, ' ').trim()
}

export function damascusTopoiForStory(story: PublishedStory): ToposNode[] {
  const byName = new Map(DAMASCUS_PLACES.map((place) => [normalizeName(place.en), place]))
  const mentions = extractPlaceMentions(story.text, DAMASCUS_BOOK_PLACES)
  const nodes: ToposNode[] = []
  const seen = new Set<string>()
  const add = (name: string, count: number, quotes: string[], context = false) => {
    const key = normalizeName(name)
    if (seen.has(key)) return
    const place = byName.get(key)
    if (!place) return
    seen.add(key)
    nodes.push({ name: place.en, en: place.en, ar: place.ar, lat: place.lat, lng: place.lng, mentions: count, quotes, ...(context ? { context: true } : {}) })
  }
  // The anchored area always participates; then literal mentions by density.
  if (story.area) add(story.area, 1, [])
  for (const mention of [...mentions].sort((a, b) => b.count - a.count || a.firstIndex - b.firstIndex)) {
    add(mention.place, mention.count, mention.quotes)
  }
  // Sparse story: spread activation to the nearest geographic neighbours so
  // the map always shows a small network instead of a single isolated dot.
  if (nodes.length < 3 && story.area) {
    const anchor = nodes[0]
    if (anchor) {
      const nearby = DAMASCUS_PLACES
        .filter((place) => !seen.has(normalizeName(place.en)))
        .map((place) => ({
          place,
          km: Math.hypot((place.lat - anchor.lat) * 111, (place.lng - anchor.lng) * 111 * Math.cos((anchor.lat * Math.PI) / 180)),
        }))
        .filter((item) => item.km >= 0.35 && item.km <= 3.5)
        .sort((a, b) => a.km - b.km)
      for (const item of nearby) {
        if (nodes.length >= 3) break
        add(item.place.en, 0, [], true)
      }
    }
  }
  return nodes
}
