import { describe, expect, it } from 'vitest'
import { spreadMarkerPoints } from '../src/assist-urban/marker-layout'

describe('marker collision avoidance', () => {
  it('separates overlapping and identical points deterministically', () => {
    const points = [
      { id: 'st_a', x: 100, y: 100 },
      { id: 'st_b', x: 100, y: 100 },
      { id: 'st_c', x: 110, y: 100 },
    ]
    const spread = spreadMarkerPoints(points, 46)
    for (let i = 0; i < spread.length; i += 1) {
      for (let j = i + 1; j < spread.length; j += 1) {
        const dx = Math.abs(spread[i]!.x - spread[j]!.x)
        const dy = Math.abs(spread[i]!.y - spread[j]!.y)
        expect(Math.max(dx, dy)).toBeGreaterThanOrEqual(45)
      }
    }
    const again = spreadMarkerPoints(points, 46)
    expect(again).toEqual(spread)
  })

  it('leaves well-separated points untouched', () => {
    const points = [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 200, y: 200 }]
    expect(spreadMarkerPoints(points, 46)).toEqual(points)
  })
})
