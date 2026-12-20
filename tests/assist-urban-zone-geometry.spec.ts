import { describe, expect, it } from 'vitest'
import {
  bboxCenterZoom,
  closeOrthogonalRing,
  geometryToLatLngs,
  latLngsToGeometry,
  orthogonalPoint,
  pointInRing,
  polygonAreaKm2,
  rectangleRing,
  sanitizeZoneGeometry,
  simplifyOrthogonalRing,
  validateZoneRing,
} from '../src/assist-urban/zone-geometry'

describe('semantic zone geometry (orthogonal, straight edges)', () => {
  it('builds axis-aligned rectangles snapped to the grid', () => {
    const ring = rectangleRing([33.8902, 35.5001], [33.9004, 35.5103])
    expect(ring).toEqual([[33.89, 35.5], [33.89, 35.51], [33.9, 35.51], [33.9, 35.5]])
    expect(validateZoneRing(ring)).toBeNull()
    expect(polygonAreaKm2(ring)).toBeGreaterThan(0.5)
    const geometry = latLngsToGeometry(ring)
    expect(geometry.coordinates[0][0]).toEqual([35.5, 33.89])
    expect(geometryToLatLngs(geometry)).toEqual(ring)
  })

  it('snaps new vertices orthogonally (never slanted)', () => {
    const prev: [number, number] = [33.89, 35.5]
    expect(orthogonalPoint(prev, [33.895, 35.501])).toEqual([33.895, 35.5])
    expect(orthogonalPoint(prev, [33.8902, 35.507])).toEqual([33.89, 35.507])
  })

  it('closes L-shaped polygons with straight orthogonal elbows and rejects slanted input', () => {
    const lShape: [number, number][] = [
      [33.89, 35.50], [33.90, 35.50], [33.90, 35.505], [33.895, 35.505], [33.895, 35.51], [33.89, 35.51],
    ]
    const closed = closeOrthogonalRing(lShape)
    expect(closed).not.toBeNull()
    expect(validateZoneRing(closed!)).toBeNull()
    expect(pointInRing([33.892, 35.502], closed!)).toBe(true)
    expect(pointInRing([33.898, 35.508], closed!)).toBe(false)

    // last not aligned with first: adds an orthogonal elbow, no diagonals
    const open: [number, number][] = [[33.89, 35.50], [33.90, 35.50], [33.90, 35.51], [33.895, 35.51]]
    const closedWithElbow = closeOrthogonalRing(open)
    expect(closedWithElbow).not.toBeNull()
    expect(validateZoneRing(closedWithElbow!)).toBeNull()

    const slanted: [number, number][] = [[33.89, 35.50], [33.895, 35.505], [33.90, 35.50], [33.89, 35.50]]
    expect(validateZoneRing(slanted)).toBe('straight')
    expect(closeOrthogonalRing(slanted)).toBeNull()
  })

  it('rejects self-intersections and collapses collinear points', () => {
    const bowtie: [number, number][] = [[0, 0], [0.04, 0], [0.04, 0.04], [0.02, 0.04], [0.02, 0.01], [0.01, 0.01], [0.01, 0.03], [0.03, 0.03], [0.03, 0.02], [0, 0.02]]
    expect(validateZoneRing(bowtie)).toBe('simple')
    expect(simplifyOrthogonalRing([[33.89, 35.50], [33.895, 35.50], [33.90, 35.50], [33.90, 35.51], [33.89, 35.51]])).toEqual([[33.89, 35.50], [33.90, 35.50], [33.90, 35.51], [33.89, 35.51]])
  })

  it('computes bbox center/zoom and sanitizes stored geometry', () => {
    const ring = rectangleRing([33.89, 35.50], [33.91, 35.53])
    const frame = bboxCenterZoom(ring)
    expect(frame.center).toEqual([33.9, 35.515])
    expect(frame.zoom).toBeGreaterThanOrEqual(10)
    expect(frame.zoom).toBeLessThanOrEqual(16)
    const geometry = latLngsToGeometry(ring)
    expect(sanitizeZoneGeometry(geometry)).toEqual(geometry)
    expect(sanitizeZoneGeometry({ type: 'Polygon', coordinates: [[[35.5, 33.89], [35.6, 33.91], [35.5, 33.89]]] })).toBeNull()
    expect(sanitizeZoneGeometry({ nope: true })).toBeNull()
  })
})

import { createPilotZone, validateZoneInput } from '../src/assist-urban/pipeline/dramaturgical-zones'

describe('pilot zone with semantic geometry', () => {
  const base = { name: 'Test Zone', city: 'Beirut', focusIt: 'fuoco', focusEn: 'focus', themeIt: 'tema', themeEn: 'theme', lat: 33.89, lon: 35.5, zoom: 14 }

  it('creates a pilot zone with orthogonal geometry and semantic themes', () => {
    const ring = rectangleRing([33.89, 35.50], [33.90, 35.51])
    const geometry = latLngsToGeometry(ring)
    const zone = createPilotZone({ ...base, geometry, themes: ['varco_aperto_chiuso_informale', 'Acqua potabile', 'Acqua potabile'] })
    expect(zone.geometry).toEqual(geometry)
    expect(zone.semanticThemes).toEqual(['varco_aperto_chiuso_informale', 'Acqua potabile'])
  })

  it('rejects slanted or malformed geometry', () => {
    const slanted = { type: 'Polygon' as const, coordinates: [[[35.5, 33.89], [35.51, 33.90], [35.5, 33.90], [35.5, 33.89]]] as [number, number][][] }
    expect(validateZoneInput({ ...base, geometry: slanted })).toBe('geometry')
    expect(() => createPilotZone({ ...base, geometry: slanted })).toThrow(/geometry/)
  })
})
