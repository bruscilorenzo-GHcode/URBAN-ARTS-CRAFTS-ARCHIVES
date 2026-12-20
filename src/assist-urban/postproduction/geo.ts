/** Geolocation declaration. Never inferred: EXIF GPS (own material only),
 *  then an explicit uploader pin, otherwise an explicit `none`. Coordinates
 *  are anonymised to the consent-selected deg-grid before they reach the
 *  utterance; the exact point stays in the job's local memory. */

import { obfuscatePoint } from '../pipeline/pii.js'
import type { GeoMode } from '../pipeline/consent.js'
import type { UtteranceGeo } from './types.js'
import type { ExifPoint } from './exif.js'

export const EXIF_CONFIDENCE = 0.6
export const PIN_CONFIDENCE = 0.9

export interface GeoInput {
  exif?: ExifPoint | null
  pin?: { lat: number, lon: number } | null
  /** EXIF is used only for the volunteer's own material. */
  ownMaterial: boolean
  geoMode: GeoMode
  res?: number
}

export function resolveGeo(input: GeoInput): UtteranceGeo {
  const allowed = input.geoMode === 'grid' || input.geoMode === 'exact'
  if (!allowed) return { source: 'none', index: null, res: null, confidence: 0 }
  const exif = input.ownMaterial ? validPoint(input.exif) : null
  const pin = validPoint(input.pin)
  const point = exif ?? pin
  if (!point) {
    // Consent is granted but no source supplied a point: still nothing is
    // inferred, and the absence is declared.
    return { source: 'none', index: null, res: null, confidence: 0 }
  }
  const source = exif ? 'exif' : 'pin'
  const res = Math.min(9, Math.max(5, Math.round(input.res ?? 8)))
  const cell = obfuscatePoint(point.lat, point.lon, res)
  return {
    source,
    index: cell.index,
    res,
    confidence: source === 'exif' ? EXIF_CONFIDENCE : PIN_CONFIDENCE,
  }
}

function validPoint(point: { lat: number, lon: number } | null | undefined): { lat: number, lon: number } | null {
  if (!point) return null
  const { lat, lon } = point
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null
  return { lat, lon }
}
