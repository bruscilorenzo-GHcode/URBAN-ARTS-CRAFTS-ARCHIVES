/** Dominant-colour extraction for map point thumbnails.
 *
 *  The photo is downsampled on a canvas and quantised into small RGB buckets;
 *  the most frequent buckets (skipping pure white background) become the
 *  point's palette. Deterministic and entirely client-side. */

export interface StoryPalette {
  dominant: string
  palette: string[]
}

interface Bucket {
  count: number
  r: number
  g: number
  b: number
}

export function extractPaletteFromRgba(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  maxColors = 4,
): StoryPalette | null {
  const total = Math.min(Math.floor(data.length / 4), width * height)
  if (total <= 0) return null
  const all = new Map<number, Bucket>()
  const nonWhite = new Map<number, Bucket>()
  for (let index = 0; index < total; index += 1) {
    const offset = index * 4
    const alpha = data[offset + 3] ?? 255
    if (alpha < 128) continue
    const r = data[offset] ?? 0
    const g = data[offset + 1] ?? 0
    const b = data[offset + 2] ?? 0
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4)
    add(all, key, r, g, b)
    if (!(r > 245 && g > 245 && b > 245)) add(nonWhite, key, r, g, b)
  }
  const source = nonWhite.size > 0 ? nonWhite : all
  if (source.size === 0) return null
  const buckets = [...source.values()].sort((a, b) => b.count - a.count)
  const palette: string[] = []
  for (const bucket of buckets) {
    const r = Math.round(bucket.r / bucket.count)
    const g = Math.round(bucket.g / bucket.count)
    const b = Math.round(bucket.b / bucket.count)
    if (palette.some((existing) => colorDistance(existing, toHex(r, g, b)) < 44)) continue
    palette.push(toHex(r, g, b))
    if (palette.length >= maxColors) break
  }
  if (palette.length === 0) return null
  return { dominant: palette[0]!, palette }
}

export async function loadImagePalette(url: string, sampleSize = 32): Promise<StoryPalette | null> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') return null
  return new Promise((resolve) => {
    const image = new Image()
    image.decoding = 'async'
    image.onload = () => {
      try {
        const canvas = document.createElement('canvas')
        canvas.width = sampleSize
        canvas.height = sampleSize
        const context = canvas.getContext('2d', { willReadFrequently: true })
        if (!context) { resolve(null); return }
        context.drawImage(image, 0, 0, sampleSize, sampleSize)
        const { data } = context.getImageData(0, 0, sampleSize, sampleSize)
        resolve(extractPaletteFromRgba(data, sampleSize, sampleSize))
      } catch {
        resolve(null)
      }
    }
    image.onerror = () => resolve(null)
    image.src = url
  })
}

export function conicRing(palette: string[]): string {
  const colors = palette.length > 0 ? palette : ['#4fb5ae']
  if (colors.length === 1) return colors[0]!
  const step = 100 / colors.length
  const stops = colors.map((color, index) => `${color} ${Math.round(index * step)}% ${Math.round((index + 1) * step)}%`)
  return `conic-gradient(${stops.join(', ')})`
}

function add(map: Map<number, Bucket>, key: number, r: number, g: number, b: number): void {
  const bucket = map.get(key)
  if (bucket) {
    bucket.count += 1
    bucket.r += r
    bucket.g += g
    bucket.b += b
  } else {
    map.set(key, { count: 1, r, g, b })
  }
}

function toHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((value) => Math.max(0, Math.min(255, value)).toString(16).padStart(2, '0')).join('')}`
}

function colorDistance(a: string, b: string): number {
  const [ar, ag, ab] = parseHex(a)
  const [br, bg, bb] = parseHex(b)
  return Math.sqrt((ar - br) ** 2 + (ag - bg) ** 2 + (ab - bb) ** 2)
}

function parseHex(hex: string): [number, number, number] {
  const value = hex.replace('#', '')
  return [
    Number.parseInt(value.slice(0, 2), 16) || 0,
    Number.parseInt(value.slice(2, 4), 16) || 0,
    Number.parseInt(value.slice(4, 6), 16) || 0,
  ]
}
