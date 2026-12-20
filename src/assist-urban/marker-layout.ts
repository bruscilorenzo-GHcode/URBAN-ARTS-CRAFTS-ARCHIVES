/** Collision avoidance for map thumbnails: deterministic pixel spread so
 *  thumbnails never overlap when zoomed out or when stories share a cell. */

export interface MarkerPoint {
  id: string
  x: number
  y: number
}

export function spreadMarkerPoints(points: MarkerPoint[], minDistance = 46, iterations = 36): MarkerPoint[] {
  const out = points.map((point) => ({ ...point }))
  if (out.length < 2 || minDistance <= 0) return out
  for (let pass = 0; pass < iterations; pass += 1) {
    let moved = false
    for (let i = 0; i < out.length; i += 1) {
      for (let j = i + 1; j < out.length; j += 1) {
        const a = out[i]!
        const b = out[j]!
        const dx = b.x - a.x
        const dy = b.y - a.y
        if (Math.abs(dx) >= minDistance || Math.abs(dy) >= minDistance) continue
        const seed = hashString(`${a.id}:${b.id}`)
        let axis: 'x' | 'y'
        if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) axis = seed % 2 === 0 ? 'x' : 'y'
        else if (Math.abs(dx) >= Math.abs(dy)) axis = 'x'
        else axis = 'y'
        if (axis === 'x') {
          const overlap = minDistance - Math.abs(dx)
          const direction = dx > 0 ? 1 : dx < 0 ? -1 : (seed % 2 === 0 ? 1 : -1)
          const push = overlap / 2 + 0.01
          a.x -= direction * push
          b.x += direction * push
        } else {
          const overlap = minDistance - Math.abs(dy)
          const direction = dy > 0 ? 1 : dy < 0 ? -1 : (seed % 2 === 0 ? 1 : -1)
          const push = overlap / 2 + 0.01
          a.y -= direction * push
          b.y += direction * push
        }
        moved = true
      }
    }
    if (!moved) break
  }
  return out
}

function hashString(value: string): number {
  let hash = 2166136261
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return Math.abs(hash)
}
