/** Automatic geolocation for parsed story cards.
 *
 *  - "Sulla mappa: punto (lat, lon)" → explicit document point, anonymised to
 *    the standard r8 grid cell;
 *  - "Sulla mappa: quartiere" → the place line is geocoded with Photon inside
 *    the active zone (bias + distance guard) and anonymised to a coarser r7
 *    area cell, honouring the author's request not to show an exact point;
 *  - anything else stays explicitly `none`: no location is invented. */

import { obfuscatePoint } from '../pipeline/pii.js'
import type { DocumentGeoSpec, DocumentStoryDraft } from './parse.js'

export const DOCUMENT_POINT_RES = 8
export const AREA_RES = 7
export const DOCUMENT_CONFIDENCE = 0.95
export const GEOCODE_CONFIDENCE = 0.5
export const DEFAULT_MAX_DISTANCE_KM = 25

export interface ResolvedStoryGeo {
  source: 'document' | 'geocode' | 'none'
  index: string | null
  res: number | null
  confidence: number
  label: string
  query?: string
  detail?: string
}

export interface GeolocateOptions {
  zoneCenter?: [number, number]
  city?: string
  fetcher?: typeof fetch
  maxDistanceKm?: number
}

interface PhotonFeature {
  geometry?: { coordinates?: unknown }
  properties?: { name?: string; city?: string; state?: string; country?: string }
}

type Fetcher = typeof fetch

export async function geolocateDocumentStory(
  draft: Pick<DocumentStoryDraft, 'geoSpec' | 'place' | 'placeLine'>,
  options: GeolocateOptions = {},
): Promise<ResolvedStoryGeo> {
  return resolveGeoSpec(draft.geoSpec, {
    ...options,
    city: options.city?.trim() || cityFromPlace(draft.place),
    areaPlace: draft.place || draft.placeLine,
  })
}

interface ResolveInput extends GeolocateOptions {
  areaPlace?: string
}

export async function resolveGeoSpec(spec: DocumentGeoSpec, options: ResolveInput = {}): Promise<ResolvedStoryGeo> {
  if (spec.kind === 'point') {
    if (!validPoint(spec.lat, spec.lon)) return none('invalid point in document')
    const cell = obfuscatePoint(spec.lat, spec.lon, DOCUMENT_POINT_RES)
    return {
      source: 'document',
      index: cell.index,
      res: DOCUMENT_POINT_RES,
      confidence: DOCUMENT_CONFIDENCE,
      label: 'punto nel documento',
    }
  }
  if (spec.kind === 'area') {
    const place = spec.place || options.areaPlace || ''
    return geocodeArea(place, options)
  }
  return none('no location instruction')
}

export function cityFromPlace(place: string): string {
  const first = place.split(',')[0]?.trim() ?? ''
  return first.length >= 2 && !/^(?:la|il|lo|le|i|gli|un|una)\b/i.test(first) ? first : ''
}

export function placeQueryCandidates(place: string, city: string): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  const push = (value: string) => {
    const clean = value.replace(/\s+/g, ' ').replace(/^[\s,;.:-]+|[\s,;.:-]+$/g, '').trim()
    if (clean.length < 2) return
    const key = clean.toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    out.push(clean)
  }
  const withCity = (value: string): string => {
    const clean = value.replace(/\s+/g, ' ').trim()
    if (!clean) return ''
    if (!city) return clean
    return clean.toLowerCase().includes(city.toLowerCase()) ? clean : `${clean}, ${city}`
  }
  const variants = (value: string) => {
    push(withCity(value))
    const folder = foldQuery(value)
    if (folder && folder.toLowerCase() !== value.toLowerCase()) push(withCity(folder))
    const countryA = value.replace(/\bdel\s+Libano\b/gi, 'du Liban')
    if (countryA !== value) push(withCity(countryA))
    const countryB = value.replace(/\bdel\s+Libano\b/gi, 'of Lebanon')
    if (countryB !== value) push(withCity(countryB))
    const countryC = value.replace(/\bLibano\b/gi, 'Liban')
    if (countryC !== value) push(withCity(countryC))
  }

  const placeClean = place.replace(/\s+/g, ' ').replace(/[.;]+$/g, '').trim()
  const segments = placeClean.split(',').map((segment) => segment.trim()).filter(Boolean)
  const cityKey = city.trim().toLowerCase()
  const nonCity = segments.filter((segment) => segment.toLowerCase() !== cityKey)
  const targets = nonCity.length > 0 ? nonCity : segments

  for (const segment of targets) {
    for (const phrase of capitalizedPhrases(segment)) variants(phrase)
  }
  for (const segment of targets) {
    const pieces = segment
      .split(/\b(?:tra|fra|verso|dietro|accanto a|a ridosso (?:di|della|del|dei)|davanti a|presso|sul|sulla|sulle|nel|nella|scendendo verso)\b/i)
      .map((piece) => piece.trim())
      .filter(Boolean)
    for (const piece of [segment, ...pieces]) {
      const cleaned = piece.replace(/^(?:la|il|lo|le|i|gli|l['’])\s+/i, '').trim()
      const stripped = cleaned.replace(/^(?:zona|quartiere|museo|giardino|strada|salita|vicolo|via)\s+(?:dei|delle|del|della|di|d['’])\s*/i, '').trim()
      for (const value of [piece, cleaned, stripped]) {
        if (!value || /^(?:il|la|lo|le|i|gli|un|una|di|da|a|in|con|su|per|tra|fra|e|verso|dietro|accanto|ridosso|davanti|presso|sul|sulla|scendendo)$/i.test(value)) continue
        variants(value)
      }
    }
  }
  return out.slice(0, 16)
}

async function geocodeArea(place: string, options: ResolveInput): Promise<ResolvedStoryGeo> {
  const city = options.city?.trim() || cityFromPlace(place)
  const candidates = placeQueryCandidates(place, city)
  const fetcher: Fetcher = options.fetcher ?? fetch
  const maxDistanceKm = options.maxDistanceKm ?? DEFAULT_MAX_DISTANCE_KM
  let lastError = ''
  for (const query of candidates) {
    try {
      const url = photonUrl(query, options.zoneCenter)
      const response = await fetcher(url, { headers: { Accept: 'application/json' } })
      if (!response.ok) { lastError = `HTTP ${response.status}`; continue }
      const data = await response.json() as { features?: PhotonFeature[] }
      const point = pickFeature(data.features ?? [], options.zoneCenter, maxDistanceKm)
      if (!point) continue
      const cell = obfuscatePoint(point.lat, point.lon, AREA_RES)
      return {
        source: 'geocode',
        index: cell.index,
        res: AREA_RES,
        confidence: GEOCODE_CONFIDENCE,
        label: point.label || query,
        query,
      }
    } catch (error) {
      lastError = error instanceof Error ? error.message : 'geocoding failed'
    }
  }
  return {
    source: 'none',
    index: null,
    res: null,
    confidence: 0,
    label: '',
    ...(lastError ? { detail: lastError } : {}),
  }
}

function photonUrl(query: string, center?: [number, number]): string {
  const params = new URLSearchParams({ q: query, limit: '5' })
  if (center && Number.isFinite(center[0]) && Number.isFinite(center[1])) {
    params.set('lat', String(center[0]))
    params.set('lon', String(center[1]))
  }
  return `/api/geocode?${params.toString()}`
}

function pickFeature(
  features: PhotonFeature[],
  center: [number, number] | undefined,
  maxDistanceKm: number,
): { lat: number; lon: number; label: string } | null {
  for (const feature of features) {
    const coordinates = feature.geometry?.coordinates
    if (!Array.isArray(coordinates) || coordinates.length < 2) continue
    const lon = Number(coordinates[0])
    const lat = Number(coordinates[1])
    if (!validPoint(lat, lon)) continue
    if (center && Number.isFinite(center[0]) && Number.isFinite(center[1])) {
      if (haversineKm(center[0], center[1], lat, lon) > maxDistanceKm) continue
    }
    const properties = feature.properties ?? {}
    const label = [properties.name, properties.city, properties.state, properties.country]
      .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
      .join(', ')
    return { lat, lon, label }
  }
  return null
}

function capitalizedPhrases(segment: string): string[] {
  const re = /[A-ZÀ-ÖØ-Þ][\p{L}\p{M}'’ʿʾ.-]*(?:\s+(?:del|della|dei|degli|delle|di|da|dal|dalla|al|alla|dello|du|de|des|of|the)\s+[A-ZÀ-ÖØ-Þ][\p{L}\p{M}'’ʿʾ.-]*|\s+[A-ZÀ-ÖØ-Þ][\p{L}\p{M}'’ʿʾ.-]*)*/gu
  const phrases: string[] = []
  for (const match of segment.matchAll(re)) {
    const phrase = match[0].trim()
    if (phrase) phrases.push(phrase)
  }
  return phrases
}

function foldQuery(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[ʿʾ’'`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function validPoint(lat: number, lon: number): boolean {
  return Number.isFinite(lat) && Number.isFinite(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (degree: number) => (degree * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

function none(detail: string): ResolvedStoryGeo {
  return { source: 'none', index: null, res: null, confidence: 0, label: '', detail }
}
