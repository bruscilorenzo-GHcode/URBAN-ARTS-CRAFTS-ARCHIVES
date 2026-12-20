import type { PublishedStory } from './story'
import type { StoryPalette } from './dominant-color'

export function isChromaticColor(color: string | undefined): boolean {
  if (!color) return false
  const match = /^#([0-9a-f]{6})$/i.exec(color)
  if (!match) return false
  const value = Number.parseInt(match[1]!, 16)
  const r = (value >> 16) & 255
  const g = (value >> 8) & 255
  const b = value & 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  return max > 0 && (max - min) / max >= 0.22
}

export function fallbackAccent(seed: string): string {
  let hash = 0
  for (let index = 0; index < seed.length; index += 1) hash = (hash * 31 + seed.charCodeAt(index)) >>> 0
  return `hsl(${hash % 360} 46% 36%)`
}

/** Chromatic accent derived from the photo palette when it actually has
 *  chroma; black-and-white photos fall back to a stable story/area hue. */
export function storyAccent(story: PublishedStory, palette?: StoryPalette | null): { accent: string; tint: string } {
  const seed = `${story.chapter ?? ''}|${story.area ?? ''}|${story.id}`
  const accent = isChromaticColor(palette?.dominant) ? palette!.dominant : fallbackAccent(seed)
  const tint = palette?.palette.find((color) => isChromaticColor(color)) ?? accent
  return { accent, tint }
}
