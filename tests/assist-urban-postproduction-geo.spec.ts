import { describe, expect, it } from 'vitest'
import { EXIF_CONFIDENCE, PIN_CONFIDENCE, resolveGeo } from '../src/assist-urban/postproduction/geo'

const EXIF = { lat: 45.5083333, lon: -73.6 }
const PIN = { lat: 38.1168, lon: 13.3616 }

describe('geolocation source declaration', () => {
  it('uses EXIF GPS for the volunteer\'s own material', () => {
    const geo = resolveGeo({ exif: EXIF, ownMaterial: true, geoMode: 'grid', res: 8 })
    expect(geo).toMatchObject({ source: 'exif', res: 8, confidence: EXIF_CONFIDENCE })
    expect(geo.source).not.toBe('none')
    if (geo.source === 'none') throw new Error('expected a cell')
    expect(geo.index).toMatch(/^gr_r8_/)
    expect(JSON.stringify(geo)).not.toContain('45.5083333')
    expect(JSON.stringify(geo)).not.toContain('-73.6')
  })

  it('never uses EXIF for third-party material', () => {
    const geo = resolveGeo({ exif: EXIF, ownMaterial: false, geoMode: 'grid' })
    expect(geo).toEqual({ source: 'none', index: null, res: null, confidence: 0 })
    const withPin = resolveGeo({ exif: EXIF, pin: PIN, ownMaterial: false, geoMode: 'grid' })
    expect(withPin.source).toBe('pin')
  })

  it('falls back to an explicit pin, with its own confidence', () => {
    const geo = resolveGeo({ pin: PIN, ownMaterial: true, geoMode: 'grid', res: 7 })
    expect(geo).toMatchObject({ source: 'pin', res: 7, confidence: PIN_CONFIDENCE })
    if (geo.source === 'none') throw new Error('expected a cell')
    expect(geo.index).toMatch(/^gr_r7_/)
    expect(JSON.stringify(geo)).not.toContain('38.1168')
  })

  it('declares none when no source is available or consent forbids geo', () => {
    expect(resolveGeo({ ownMaterial: true, geoMode: 'grid' })).toEqual({
      source: 'none', index: null, res: null, confidence: 0,
    })
    expect(resolveGeo({ exif: EXIF, pin: PIN, ownMaterial: true, geoMode: 'none' })).toEqual({
      source: 'none', index: null, res: null, confidence: 0,
    })
    expect(resolveGeo({ exif: EXIF, ownMaterial: true, geoMode: 'bogus' as 'grid' })).toEqual({
      source: 'none', index: null, res: null, confidence: 0,
    })
  })

  it('rejects invalid coordinates instead of clamping them', () => {
    expect(resolveGeo({ exif: { lat: 120, lon: 10 }, ownMaterial: true, geoMode: 'grid' })).toEqual({
      source: 'none', index: null, res: null, confidence: 0,
    })
    expect(resolveGeo({ pin: { lat: Number.NaN, lon: 0 }, ownMaterial: true, geoMode: 'grid' })).toEqual({
      source: 'none', index: null, res: null, confidence: 0,
    })
    expect(resolveGeo({ pin: { lat: 10, lon: 200 }, ownMaterial: true, geoMode: 'grid' }).source).toBe('none')
  })
})
