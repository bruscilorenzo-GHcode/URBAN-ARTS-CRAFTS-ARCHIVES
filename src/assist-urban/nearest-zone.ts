/** Nearest active Dramaturgical Zone for automatic localisation. */

import type { DramaturgicalZone } from './pipeline/dramaturgical-zones'

export function haversineKm(a: [number, number], b: [number, number]): number {
  const toRad = (degree: number) => (degree * Math.PI) / 180
  const dLat = toRad(b[0] - a[0])
  const dLon = toRad(b[1] - a[1])
  const value = Math.sin(dLat / 2) ** 2
    + Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLon / 2) ** 2
  return 6371 * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value))
}

export function nearestActiveZone(
  point: [number, number],
  zones: DramaturgicalZone[],
): { zone: DramaturgicalZone; distanceKm: number } | null {
  if (!Number.isFinite(point[0]) || !Number.isFinite(point[1])) return null
  let best: { zone: DramaturgicalZone; distanceKm: number } | null = null
  for (const zone of zones) {
    if (zone.status !== 'active') continue
    if (!Number.isFinite(zone.center[0]) || !Number.isFinite(zone.center[1])) continue
    const distanceKm = haversineKm(point, zone.center)
    if (!best || distanceKm < best.distanceKm) best = { zone, distanceKm }
  }
  return best
}
