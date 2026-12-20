/** Deterministic metadata probes: image dimensions from container headers and
 *  a trilingual stop-word language guess. No decoding library, no model. */

import type { Lang, MediaKind, MediaMeta } from './types.js'

export interface Dimensions {
  width: number
  height: number
}

export function probeDimensions(bytes: Uint8Array): Dimensions | null {
  if (isPng(bytes)) {
    if (bytes.length < 24) return null
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    if (String.fromCharCode(bytes[12]!, bytes[13]!, bytes[14]!, bytes[15]!) !== 'IHDR') return null
    return valid(view.getUint32(16), view.getUint32(20))
  }
  if (isJpeg(bytes)) return jpegDimensions(bytes)
  if (isGif(bytes)) {
    if (bytes.length < 10) return null
    return valid(bytes[6]! | (bytes[7]! << 8), bytes[8]! | (bytes[9]! << 8))
  }
  return null
}

function valid(width: number, height: number): Dimensions | null {
  if (!Number.isInteger(width) || !Number.isInteger(height)) return null
  if (width < 1 || height < 1 || width > 100_000 || height > 100_000) return null
  return { width, height }
}

function isPng(bytes: Uint8Array): boolean {
  return bytes.length >= 8
    && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
    && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
}

function isJpeg(bytes: Uint8Array): boolean {
  return bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xd8
}

function isGif(bytes: Uint8Array): boolean {
  return bytes.length >= 6
    && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46
    && bytes[3] === 0x38 && (bytes[4] === 0x37 || bytes[4] === 0x39) && bytes[5] === 0x61
}

function jpegDimensions(bytes: Uint8Array): Dimensions | null {
  let offset = 2
  while (offset + 9 <= bytes.length) {
    if (bytes[offset] !== 0xff) return null
    let marker = bytes[offset + 1]!
    while (marker === 0xff) {
      offset += 1
      marker = bytes[offset + 1]!
    }
    offset += 2
    if (marker === 0xd9 || marker === 0xda) return null
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue
    const length = (bytes[offset]! << 8) | bytes[offset + 1]!
    if (length < 2 || offset + length > bytes.length) return null
    if (isStartOfFrame(marker)) {
      if (offset + 7 > bytes.length) return null
      const height = (bytes[offset + 3]! << 8) | bytes[offset + 4]!
      const width = (bytes[offset + 5]! << 8) | bytes[offset + 6]!
      return valid(width, height)
    }
    offset += length
  }
  return null
}

function isStartOfFrame(marker: number): boolean {
  return (marker >= 0xc0 && marker <= 0xc3)
    || (marker >= 0xc5 && marker <= 0xc7)
    || (marker >= 0xc9 && marker <= 0xcb)
    || (marker >= 0xcd && marker <= 0xcf)
}

const STOPWORDS: Record<Lang, string[]> = {
  it: ['che', 'non', 'per', 'con', 'una', 'sono', 'questo', 'questa', 'della', 'delle', 'gli', 'anche', 'come', 'più', 'dove'],
  en: ['the', 'and', 'you', 'with', 'this', 'that', 'have', 'from', 'they', 'was', 'are', 'not', 'for', 'where', 'there'],
  fr: ['les', 'des', 'une', 'est', 'dans', 'pour', 'avec', 'pas', 'que', 'sur', 'nous', 'vous', 'ils', 'plus', 'où'],
}

const LANGS: Lang[] = ['it', 'en', 'fr']

export interface LanguageGuess {
  lang: Lang
  confidence: number
  hits: Record<Lang, number>
}

/** Deterministic stop-word vote; ties and empty input fall back to the
 *  uploader's declared language. */
export function detectLanguage(text: string, fallback: Lang = 'it'): LanguageGuess {
  const tokens = text.toLowerCase().match(/[\p{L}]+/gu) ?? []
  const hits: Record<Lang, number> = { it: 0, en: 0, fr: 0 }
  for (const token of tokens) {
    for (const lang of LANGS) {
      if (STOPWORDS[lang].includes(token)) hits[lang] += 1
    }
  }
  const ranked = [...LANGS].sort((a, b) => hits[b] - hits[a] || LANGS.indexOf(a) - LANGS.indexOf(b))
  const top = ranked[0]!
  const second = ranked[1]!
  if (hits[top] < 2 || hits[top] === hits[second]) return { lang: fallback, confidence: 0, hits }
  return { lang: top, confidence: hits[top] / Math.max(1, tokens.length), hits }
}

export interface MetaInput {
  kind: MediaKind
  size: number
  text: string
  declaredLang: Lang
  durationMs?: number | null
  bytes?: Uint8Array | null
}

export function buildMediaMeta(input: MetaInput): MediaMeta {
  const dims = input.kind === 'image' && input.bytes ? probeDimensions(input.bytes) : null
  const guess = detectLanguage(input.text, input.declaredLang)
  return {
    kind: input.kind,
    size: input.size,
    ...(dims ? { width: dims.width, height: dims.height } : {}),
    ...(input.kind === 'audio' || input.kind === 'video' ? { durationMs: input.durationMs ?? null } : {}),
    lang: guess.lang,
  }
}
