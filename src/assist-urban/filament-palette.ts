/** Palette helpers for the fabric layer: every story's string takes its
 *  colours from the dominant palette of its image/media (when available),
 *  falling back to the media-kind accent. Also mixes cell colours. */

const HEX_RE = /^#[0-9a-f]{6}$/i

export const MEDIA_KIND_COLORS: Record<string, string> = {
  image: '#4fb5ae',
  video: '#e66c52',
  audio: '#d9a441',
  text: '#8a857a',
  mixed: '#8b7bb8',
}

export function storyFabricPalette(imagePalette: string[] | null | undefined, mediaKinds: string[]): string[] {
  const valid = (imagePalette ?? []).filter((color) => typeof color === 'string' && HEX_RE.test(color)).slice(0, 4)
  if (valid.length > 0) return valid
  const kinds = [...new Set(mediaKinds)]
  const kind = kinds.length > 1 ? 'mixed' : (kinds[0] ?? 'text')
  return [MEDIA_KIND_COLORS[kind] ?? MEDIA_KIND_COLORS.text!]
}

export function mixHexColors(colors: string[]): string | null {
  const valid = colors.filter((color) => HEX_RE.test(color))
  if (valid.length === 0) return null
  let r = 0
  let g = 0
  let b = 0
  for (const color of valid) {
    const value = color.slice(1)
    r += Number.parseInt(value.slice(0, 2), 16)
    g += Number.parseInt(value.slice(2, 4), 16)
    b += Number.parseInt(value.slice(4, 6), 16)
  }
  const toHex = (channel: number) => Math.max(0, Math.min(255, Math.round(channel / valid.length))).toString(16).padStart(2, '0')
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`
}

export function edgeGradientStops(
  fromPalette: string[] | undefined,
  toPalette: string[] | undefined,
  fallback: string,
): Array<[number, string]> {
  const from = (fromPalette ?? []).filter((color) => HEX_RE.test(color))
  const to = (toPalette ?? []).filter((color) => HEX_RE.test(color))
  if (from.length === 0 && to.length === 0) return [[0, fallback], [1, fallback]]
  const a = from.length > 0 ? from : to
  const b = to.length > 0 ? to : from
  return [
    [0, a[0]!],
    [0.35, a[1] ?? a[0]!],
    [0.65, b[1] ?? b[0]!],
    [1, b[0]!],
  ]
}
