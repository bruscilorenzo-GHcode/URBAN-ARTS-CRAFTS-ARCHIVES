import { describe, expect, it } from 'vitest'
import { findTiffStart, parseExif, parseExifGps } from '../src/assist-urban/postproduction/exif'
import { buildMediaMeta, detectLanguage, probeDimensions } from '../src/assist-urban/postproduction/metadata'
import {
  makeGif,
  makeJpegWithDimensions,
  makeJpegWithExif,
  makePng,
  makePngWithExif,
} from './fixtures/postproduction'

describe('EXIF reader', () => {
  it('reads GPS degrees, refs and the capture timestamp from a JPEG', () => {
    const jpeg = makeJpegWithExif({ lat: 45.5083333, lon: -73.6 })
    const exif = parseExif(jpeg)
    expect(exif?.point?.lat).toBeCloseTo(45.5083333, 5)
    expect(exif?.point?.lon).toBeCloseTo(-73.6, 5)
    expect(exif?.capturedAt).toBe('2026-11-16T12:34:56')
    expect(findTiffStart(jpeg)).toBe(12)
  })

  it('honours southern and eastern references', () => {
    const south = parseExifGps(makeJpegWithExif({ lat: -33.9, lon: 151.2 }))
    expect(south?.lat).toBeCloseTo(-33.9, 5)
    expect(south?.lon).toBeCloseTo(151.2, 5)
  })

  it('reads an eXIf chunk from a PNG container', () => {
    const exif = parseExif(makePngWithExif({ lat: 38.1168, lon: 13.3616 }))
    expect(exif?.point?.lat).toBeCloseTo(38.1168, 5)
    expect(exif?.point?.lon).toBeCloseTo(13.3616, 5)
  })

  it('returns null instead of guessing when there is no EXIF or it is corrupt', () => {
    expect(parseExif(makePng(10, 10))).toBeNull()
    expect(parseExif(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]))).toBeNull()
    expect(parseExif(makeGif(4, 4))).toBeNull()
    expect(parseExif(new Uint8Array(0))).toBeNull()
    expect(parseExifGps(new TextEncoder().encode('not an image'))).toBeNull()
  })
})

describe('deterministic metadata', () => {
  it('probes image dimensions from PNG, JPEG and GIF headers', () => {
    expect(probeDimensions(makePng(1920, 1080))).toEqual({ width: 1920, height: 1080 })
    expect(probeDimensions(makeJpegWithDimensions(800, 600))).toEqual({ width: 800, height: 600 })
    expect(probeDimensions(makeGif(320, 240))).toEqual({ width: 320, height: 240 })
    expect(probeDimensions(new Uint8Array([1, 2, 3]))).toBeNull()
  })

  it('guesses language from stop words and falls back to the declared one', () => {
    expect(detectLanguage('the street is closed and the bus is not there', 'it').lang).toBe('en')
    expect(detectLanguage('la strada non è sicura per chi va in bici', 'en').lang).toBe('it')
    expect(detectLanguage('les habitants ne sont pas d\'accord avec ce projet', 'en').lang).toBe('fr')
    expect(detectLanguage('breve', 'fr')).toMatchObject({ lang: 'fr', confidence: 0 })
  })

  it('builds a media meta object without inventing duration', () => {
    const meta = buildMediaMeta({
      kind: 'image',
      size: 2048,
      text: 'la strada non è sicura',
      declaredLang: 'it',
      bytes: makePng(640, 480),
    })
    expect(meta).toMatchObject({ kind: 'image', size: 2048, width: 640, height: 480, lang: 'it' })
    const audio = buildMediaMeta({ kind: 'audio', size: 10, text: '', declaredLang: 'en' })
    expect(audio.durationMs).toBeNull()
    expect(audio).not.toHaveProperty('width')
  })
})
