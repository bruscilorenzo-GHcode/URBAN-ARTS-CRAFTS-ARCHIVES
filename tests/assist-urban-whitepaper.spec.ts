import { describe, expect, it } from 'vitest'
import { WHITEPAPER, whitepaperFile } from '../src/assist-urban/whitepaper'

describe('whitepaper metadata', () => {
  it('points each UI language to its own published PDF', () => {
    expect(whitepaperFile('it')).toBe('/whitepaper/versioni-oltre-i-confini-giornalisti-v7.2-it.pdf')
    expect(whitepaperFile('en')).toBe('/whitepaper/versions-across-borders-journalists-v7.2-en.pdf')
    expect(WHITEPAPER.files.it).not.toBe(WHITEPAPER.files.en)
    expect(WHITEPAPER.version).toBe('v7.2')
    expect(WHITEPAPER.pages).toBe(17)
  })
})
