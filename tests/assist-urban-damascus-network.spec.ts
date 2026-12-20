import { describe, expect, it } from 'vitest'
import { damascusTopoiForStory } from '../src/assist-urban/book/network'
import { isChromaticColor, storyAccent } from '../src/assist-urban/story-accent'
import type { PublishedStory } from '../src/assist-urban/story'

function story(partial: Partial<PublishedStory>): PublishedStory {
  return {
    id: 'st_test', text: '', ts: '2026-12-19T11:00:00.000Z', lang: 'it', dz: 'damasco',
    author_pseudonym: 'anon_test', geo: null, media: [], ...partial,
  } as PublishedStory
}

describe('Damasco geographic topoi network', () => {
  it('activates literal topoi from the story plus the anchored area', () => {
    const nodes = damascusTopoiForStory(story({
      area: 'Bab Tuma',
      text: 'Damasco non è un mosaico · Bab Tuma\n\nA Bab Tuma, tra Haret el-Yahud e la Moschea degli Omayyadi, si cammina lungo la Via Diritta.',
    }))
    const names = nodes.map((node) => node.name)
    expect(names).toContain('Bab Tuma')
    expect(names).toContain('Haret el-Yahud')
    expect(names).toContain('Umayyad Mosque')
    expect(names).toContain('Straight Street')
    expect(names).toContain('Damascus')
  })

  it('adds nearby contextual topoi when the story mentions only its area', () => {
    const nodes = damascusTopoiForStory(story({ area: 'Old City', text: 'Città geopolitica · Old City\n\nIl suq vive.' }))
    expect(nodes.length).toBeGreaterThanOrEqual(2)
    expect(nodes[0]?.name).toBe('Old City')
    expect(nodes.some((node) => node.context)).toBe(true)
  })

  it('keeps the chromatic accent stable even for black-and-white photo palettes', () => {
    expect(isChromaticColor('#777777')).toBe(false)
    const gray = { dominant: '#777777', palette: ['#777777', '#888888'] } as never
    const a = storyAccent(story({ area: 'Bab Tuma', chapter: 'Città geopolitica' }), gray)
    expect(a.accent.startsWith('hsl(')).toBe(true)
    expect(isChromaticColor('#b23a48')).toBe(true)
    const color = { dominant: '#b23a48', palette: ['#b23a48', '#dddddd'] } as never
    expect(storyAccent(story({}), color).accent).toBe('#b23a48')
  })
})
