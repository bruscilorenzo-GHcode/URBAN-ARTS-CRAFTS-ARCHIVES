import { describe, expect, it } from 'vitest'
import { WHITEPAPER, whitepaperFile } from '../src/assist-urban/whitepaper'

describe('whitepaper metadata', () => {
  it('points to the Napoli Est living-archives whitepaper v1.0 (IT)', () => {
    expect(WHITEPAPER.version).toBe('v1.0')
    expect(WHITEPAPER.pages).toBe(13)
    expect(WHITEPAPER.available).toEqual(['it'])
    expect(whitepaperFile('it')).toBe('/whitepaper/archivi-viventi-spazio-pubblico-v1.0-it.pdf')
    expect(whitepaperFile('en')).toBe('/whitepaper/archivi-viventi-spazio-pubblico-v1.0-it.pdf')
  })
})
