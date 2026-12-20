import { describe, expect, it } from 'vitest'
import { MEDIA_KIND_COLORS, edgeGradientStops, mixHexColors, storyFabricPalette } from '../src/assist-urban/filament-palette'

describe('filament palette coherence', () => {
  it('uses the image palette when available and falls back to media kind colour', () => {
    expect(storyFabricPalette(['#112233', '#445566', 'bad', '#778899'], ['image'])).toEqual(['#112233', '#445566', '#778899'])
    expect(storyFabricPalette(undefined, ['image'])).toEqual([MEDIA_KIND_COLORS.image])
    expect(storyFabricPalette([], ['audio'])).toEqual([MEDIA_KIND_COLORS.audio])
    expect(storyFabricPalette([], ['audio', 'image'])).toEqual([MEDIA_KIND_COLORS.mixed])
    expect(storyFabricPalette([], [])).toEqual([MEDIA_KIND_COLORS.text])
  })

  it('mixes cell colours and builds two-ended filament gradients', () => {
    expect(mixHexColors(['#ff0000', '#0000ff'])).toBe('#800080')
    expect(mixHexColors(['bad'])).toBeNull()
    expect(edgeGradientStops(['#ff0000', '#aa0000'], ['#0000ff', '#0000aa'], '#888888')).toEqual([
      [0, '#ff0000'],
      [0.35, '#aa0000'],
      [0.65, '#0000aa'],
      [1, '#0000ff'],
    ])
    expect(edgeGradientStops(undefined, undefined, '#888888')).toEqual([[0, '#888888'], [1, '#888888']])
    expect(edgeGradientStops(['#ff0000'], undefined, '#888888')[0]).toEqual([0, '#ff0000'])
  })
})
