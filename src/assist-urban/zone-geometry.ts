/** Hand-drawn semantic zones: orthogonal polygons with straight horizontal /
 *  vertical edges only (never slanted or freehand), snapped to a small
 *  lat/lng grid. Pure helpers, no Leaflet dependency. */

export type LatLng = [number, number]

export interface ZonePolygonGeometry {
  type: 'Polygon'
  /** GeoJSON winding order: [lng, lat][], closed ring. */
  coordinates: [number, number][][]
}

export const ZONE_GRID_STEP = 0.001
export const MIN_ZONE_VERTICES = 4
export const MAX_ZONE_VERTICES = 64
export const EUPS = 1e-9

export function snapCoordinate(value: number, step = ZONE_GRID_STEP): number {
  return Math.round(value / step) * step
}

export function snapPoint(point: LatLng, step = ZONE_GRID_STEP): LatLng {
  return [Number(snapCoordinate(point[0], step).toFixed(6)), Number(snapCoordinate(point[1], step).toFixed(6))]
}

/** Snap the next vertex so the segment from `previous` is exactly horizontal
 *  or vertical (dominant direction), with the moving coordinate on the grid. */
export function orthogonalPoint(previous: LatLng, raw: LatLng, step = ZONE_GRID_STEP): LatLng {
  const [rawLat, rawLng] = snapPoint(raw, step)
  const dLat = Math.abs(rawLat - previous[0])
  const dLng = Math.abs(rawLng - previous[1])
  if (dLat >= dLng) return [rawLat, previous[1]]
  return [previous[0], rawLng]
}

export function rectangleRing(cornerA: LatLng, cornerB: LatLng, step = ZONE_GRID_STEP): LatLng[] {
  const a = snapPoint(cornerA, step)
  const b = snapPoint(cornerB, step)
  if (Math.abs(a[0] - b[0]) < EUPS || Math.abs(a[1] - b[1]) < EUPS) return []
  return [[a[0], a[1]], [a[0], b[1]], [b[0], b[1]], [b[0], a[1]]]
}

export function geometryToLatLngs(geometry: ZonePolygonGeometry | null | undefined): LatLng[] {
  const ring = geometry?.coordinates?.[0]
  if (!Array.isArray(ring) || ring.length < 3) return []
  const points: LatLng[] = []
  for (const coordinate of ring) {
    if (!Array.isArray(coordinate) || coordinate.length < 2) continue
    const lng = Number(coordinate[0])
    const lat = Number(coordinate[1])
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue
    points.push([lat, lng])
  }
  if (points.length > 1) {
    const first = points[0]!
    const last = points[points.length - 1]!
    if (Math.abs(first[0] - last[0]) < EUPS && Math.abs(first[1] - last[1]) < EUPS) points.pop()
  }
  return points
}

export function latLngsToGeometry(ring: LatLng[]): ZonePolygonGeometry {
  const closed = ring.length > 0 ? [...ring, ring[0]!] : []
  return { type: 'Polygon', coordinates: [closed.map(([lat, lng]) => [lng, lat])] }
}

export function simplifyOrthogonalRing(points: LatLng[]): LatLng[] {
  const out: LatLng[] = []
  for (const point of points) {
    const previous = out[out.length - 1]
    if (previous && Math.abs(previous[0] - point[0]) < EUPS && Math.abs(previous[1] - point[1]) < EUPS) continue
    out.push([point[0], point[1]])
  }
  let changed = true
  while (changed && out.length >= 3) {
    changed = false
    for (let index = 0; index < out.length; index += 1) {
      const count = out.length
      if (count <= 3) break
      const prev = out[(index - 1 + count) % count]!
      const curr = out[index]!
      const next = out[(index + 1) % count]!
      const sameLat = Math.abs(prev[0] - curr[0]) < EUPS && Math.abs(curr[0] - next[0]) < EUPS
      const sameLng = Math.abs(prev[1] - curr[1]) < EUPS && Math.abs(curr[1] - next[1]) < EUPS
      if (sameLat || sameLng) {
        out.splice(index, 1)
        changed = true
        break
      }
    }
  }
  return out
}

function isOrthogonalRing(ring: LatLng[]): boolean {
  if (ring.length < MIN_ZONE_VERTICES) return false
  for (let index = 0; index < ring.length; index += 1) {
    const a = ring[index]!
    const b = ring[(index + 1) % ring.length]!
    const horizontal = Math.abs(a[0] - b[0]) < EUPS && Math.abs(a[1] - b[1]) > EUPS
    const vertical = Math.abs(a[1] - b[1]) < EUPS && Math.abs(a[0] - b[0]) > EUPS
    if (!horizontal && !vertical) return false
  }
  return true
}

function orientation(a: LatLng, b: LatLng, c: LatLng): number {
  const value = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
  return Math.abs(value) < EUPS ? 0 : value > 0 ? 1 : -1
}

function onSegment(a: LatLng, b: LatLng, p: LatLng): boolean {
  return Math.min(a[0], b[0]) - EUPS <= p[0] && p[0] <= Math.max(a[0], b[0]) + EUPS
    && Math.min(a[1], b[1]) - EUPS <= p[1] && p[1] <= Math.max(a[1], b[1]) + EUPS
}

function segmentsIntersect(a: LatLng, b: LatLng, c: LatLng, d: LatLng): boolean {
  const o1 = orientation(a, b, c)
  const o2 = orientation(a, b, d)
  const o3 = orientation(c, d, a)
  const o4 = orientation(c, d, b)
  if (o1 !== o2 && o3 !== o4) return true
  if (o1 === 0 && onSegment(a, b, c)) return true
  if (o2 === 0 && onSegment(a, b, d)) return true
  if (o3 === 0 && onSegment(c, d, a)) return true
  if (o4 === 0 && onSegment(c, d, b)) return true
  return false
}

function isSimpleRing(ring: LatLng[]): boolean {
  const count = ring.length
  for (let i = 0; i < count; i += 1) {
    const a = ring[i]!
    const b = ring[(i + 1) % count]!
    for (let j = i + 1; j < count; j += 1) {
      if (j === i || (j + 1) % count === i || (i + 1) % count === j) continue
      const c = ring[j]!
      const d = ring[(j + 1) % count]!
      if (segmentsIntersect(a, b, c, d)) return false
    }
  }
  return true
}

export function polygonAreaKm2(ring: LatLng[]): number {
  if (ring.length < 3) return 0
  const meanLat = ring.reduce((sum, point) => sum + point[0], 0) / ring.length
  const kmPerLat = 110.574
  const kmPerLng = 111.32 * Math.cos((meanLat * Math.PI) / 180)
  let sum = 0
  for (let index = 0; index < ring.length; index += 1) {
    const a = ring[index]!
    const b = ring[(index + 1) % ring.length]!
    const ax = a[1] * kmPerLng
    const ay = a[0] * kmPerLat
    const bx = b[1] * kmPerLng
    const by = b[0] * kmPerLat
    sum += ax * by - bx * ay
  }
  return Math.abs(sum) / 2
}

export function polygonCentroid(ring: LatLng[]): LatLng {
  if (ring.length === 0) return [0, 0]
  const lat = ring.reduce((sum, point) => sum + point[0], 0) / ring.length
  const lng = ring.reduce((sum, point) => sum + point[1], 0) / ring.length
  return [Number(lat.toFixed(6)), Number(lng.toFixed(6))]
}

export function polygonBBox(ring: LatLng[]): [number, number, number, number] {
  let minLat = Infinity
  let minLng = Infinity
  let maxLat = -Infinity
  let maxLng = -Infinity
  for (const [lat, lng] of ring) {
    if (lat < minLat) minLat = lat
    if (lat > maxLat) maxLat = lat
    if (lng < minLng) minLng = lng
    if (lng > maxLng) maxLng = lng
  }
  return [minLat, minLng, maxLat, maxLng]
}

export function bboxCenterZoom(ring: LatLng[]): { center: LatLng; zoom: number } {
  const [minLat, minLng, maxLat, maxLng] = polygonBBox(ring)
  const center: LatLng = [Number(((minLat + maxLat) / 2).toFixed(6)), Number(((minLng + maxLng) / 2).toFixed(6))]
  const span = Math.max(maxLat - minLat, maxLng - minLng, 0.002)
  const zoom = Math.min(16, Math.max(10, Math.floor(Math.log2(360 / (span * 1.6)))))
  return { center, zoom }
}

/** Try to close an orthogonal polygon with straight segments only. If the
 *  last vertex is not aligned with the first, insert one orthogonal elbow. */
export function closeOrthogonalRing(points: LatLng[]): LatLng[] | null {
  const ring = simplifyOrthogonalRing(points)
  if (ring.length < 3) return null
  const first = ring[0]!
  let last = ring[ring.length - 1]!
  const previous = ring[ring.length - 2]!
  const aligned = Math.abs(last[0] - first[0]) < EUPS || Math.abs(last[1] - first[1]) < EUPS
  if (!aligned) {
    const lastEdgeHorizontal = Math.abs(previous[0] - last[0]) < EUPS && Math.abs(previous[1] - last[1]) > EUPS
    const elbow: LatLng = lastEdgeHorizontal ? [first[0], last[1]] : [last[0], first[1]]
    if ((Math.abs(elbow[0] - last[0]) > EUPS || Math.abs(elbow[1] - last[1]) > EUPS)
      && (Math.abs(elbow[0] - first[0]) > EUPS || Math.abs(elbow[1] - first[1]) > EUPS)) {
      ring.push(elbow)
    }
  }
  const closed = simplifyOrthogonalRing(ring)
  if (closed.length < MIN_ZONE_VERTICES || closed.length > MAX_ZONE_VERTICES) return null
  if (!isOrthogonalRing(closed) || !isSimpleRing(closed)) return null
  if (polygonAreaKm2(closed) < 0.0001) return null
  return closed
}

export type ZoneGeometryError = 'vertices' | 'straight' | 'simple' | 'area'

export function validateZoneRing(ring: LatLng[]): ZoneGeometryError | null {
  if (ring.length < MIN_ZONE_VERTICES || ring.length > MAX_ZONE_VERTICES) return 'vertices'
  if (!isOrthogonalRing(ring)) return 'straight'
  if (!isSimpleRing(ring)) return 'simple'
  if (polygonAreaKm2(ring) < 0.0001) return 'area'
  return null
}

export function sanitizeZoneGeometry(raw: unknown): ZonePolygonGeometry | null {
  if (!raw || typeof raw !== 'object') return null
  const candidate = raw as Partial<ZonePolygonGeometry>
  if (candidate.type !== 'Polygon' || !Array.isArray(candidate.coordinates) || !Array.isArray(candidate.coordinates[0])) return null
  for (const coordinate of candidate.coordinates[0]) {
    if (!Array.isArray(coordinate) || coordinate.length < 2) return null
    const lng = Number(coordinate[0])
    const lat = Number(coordinate[1])
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) return null
  }
  const ring = geometryToLatLngs(candidate as ZonePolygonGeometry)
  const simplified = simplifyOrthogonalRing(ring)
  if (validateZoneRing(simplified)) return null
  return latLngsToGeometry(simplified)
}

export function pointInRing(point: LatLng, ring: LatLng[]): boolean {
  if (ring.length < 3) return false
  const [lat, lng] = point
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const a = ring[i]!
    const b = ring[j]!
    const intersects = ((a[0] > lat) !== (b[0] > lat))
      && (lng < ((b[1] - a[1]) * (lat - a[0])) / ((b[0] - a[0]) || EUPS) + a[1])
    if (intersects) inside = !inside
  }
  return inside
}
