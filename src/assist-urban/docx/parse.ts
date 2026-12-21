/** Deterministic .docx story-card parser.
 *
 *  Reads word/document.xml + relationships + embedded images and splits a
 *  numbered dossier ("1. Title", "2. Title", …) into story drafts. Every
 *  draft keeps the author's words verbatim; the only removed line is the
 *  "Sulla mappa: …" instruction (which contains exact coordinates or an
 *  original filename and never belongs to a public story). Nothing is
 *  generated: place, time, point/area instruction and photo come from the
 *  document itself. */

import { normalizeText } from '../postproduction/normalize.js'
import { readZipArchive } from './zip.js'

export type DocumentGeoSpec =
  | { kind: 'point'; lat: number; lon: number }
  | { kind: 'area'; place: string }
  | { kind: 'none' }

export interface DocumentPhoto {
  contentType: string
  bytes: Uint8Array
}

export interface DocumentStoryDraft {
  index: number
  title: string
  place: string
  when: string
  placeLine: string
  text: string
  geoSpec: DocumentGeoSpec
  /** Literal "Sulla mappa:" line, kept in memory only for preflight checks. */
  geoLine?: string
  why?: string
  links?: string
  /** Dominant themes from a "Temi:" / "Themes:" line in the document. */
  themes?: string[]
  photo?: DocumentPhoto
}

export interface ParsedDocument {
  title: string
  stories: DocumentStoryDraft[]
}

interface XmlParagraph {
  text: string
  embeds: string[]
}

const DAY_RE = /\b(?:Lunedì|Martedì|Mercoledì|Giovedì|Venerdì|Sabato|Domenica|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|Lundi|Mardi|Mercredi|Jeudi|Vendredi|Samedi|Dimanche)(?=\s|$|[,.;:])/i
const HEADING_RE = /^\s*(\d{1,2})[.)]\s+(.+?)\s*$/
const MAP_LINE_RE = /^(?:Sulla mappa|On the map|Sur la carte)\s*:\s*(.*)$/i
const WHY_LINE_RE = /^(?:Perché questo punto|Why this point|Pourquoi ce point)\s*:\s*(.*)$/i
const LINKS_LINE_RE = /^(?:Legami|Links|Liens)\s*:\s*(.*)$/i
const THEMES_LINE_RE = /^(?:Temi|Themes|Thèmes)\s*:\s*(.*)$/i
const POINT_RE = /(?:punto|point)\s*\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\)/i

const CONTENT_TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
}

export async function parseDocxStories(bytes: Uint8Array): Promise<ParsedDocument> {
  const archive = await readZipArchive(bytes)
  const documentEntry = archive.entries.get('word/document.xml')
  if (!documentEntry) throw new Error('not a .docx document: word/document.xml missing')
  const relsEntry = archive.entries.get('word/_rels/document.xml.rels')
  const relationships = relsEntry
    ? parseRelationships(new TextDecoder('utf-8').decode(relsEntry))
    : new Map<string, string>()
  const paragraphs = extractParagraphs(new TextDecoder('utf-8').decode(documentEntry))
  const resolvePhoto = (embed: string): DocumentPhoto | undefined => {
    const target = relationships.get(embed)
    if (!target) return undefined
    const entry = archive.entries.get(resolveWordTarget(target))
    if (!entry) return undefined
    const extension = target.split('.').pop()?.toLowerCase() ?? ''
    return { contentType: CONTENT_TYPES[extension] ?? 'application/octet-stream', bytes: entry }
  }
  return buildStoriesFromParagraphs(paragraphs, resolvePhoto)
}

export interface StoryParagraph {
  text: string
  embeds?: string[]
}

export function buildStoriesFromParagraphs(
  paragraphs: StoryParagraph[],
  resolvePhoto?: (embed: string) => DocumentPhoto | undefined,
): ParsedDocument {
  const title = paragraphs.find((paragraph) => paragraph.text.trim())?.text.trim() ?? ''
  const starts = findStoryStarts(paragraphs)
  if (starts.length === 0) throw new Error('no numbered story cards found in the document')
  const stories: DocumentStoryDraft[] = []
  for (let position = 0; position < starts.length; position += 1) {
    const start = starts[position]!
    const end = starts[position + 1] ?? paragraphs.length
    const heading = paragraphs[start]!.text.match(HEADING_RE)!
    const block = paragraphs.slice(start + 1, end)
    const draft = buildStoryDraft(Number(heading[1]), heading[2]!.trim(), block, resolvePhoto)
    stories.push(draft)
  }
  return { title, stories }
}

function findStoryStarts(paragraphs: StoryParagraph[]): number[] {
  const starts: number[] = []
  let expected = 1
  for (let index = 0; index < paragraphs.length; index += 1) {
    const match = paragraphs[index]!.text.match(HEADING_RE)
    if (!match) continue
    if (Number(match[1]) !== expected) continue
    starts.push(index)
    expected += 1
  }
  return starts
}

function buildStoryDraft(
  index: number,
  title: string,
  block: StoryParagraph[],
  resolvePhoto?: (embed: string) => DocumentPhoto | undefined,
): DocumentStoryDraft {
  let placeLine = ''
  let place = ''
  let when = ''
  let geoSpec: DocumentGeoSpec = { kind: 'none' }
  let geoLine: string | undefined
  let why: string | undefined
  let links: string | undefined
  let themes: string[] | undefined
  let photo: DocumentPhoto | undefined
  const content: string[] = []

  for (const paragraph of block) {
    if (!photo && resolvePhoto) {
      for (const embed of paragraph.embeds ?? []) {
        const resolved = resolvePhoto(embed)
        if (resolved) { photo = resolved; break }
      }
    }
    const line = paragraph.text.trim()
    if (!line) continue
    if (!placeLine) {
      placeLine = line
      const day = line.match(DAY_RE)
      if (day && day.index !== undefined && day.index > 0) {
        place = line.slice(0, day.index).trim().replace(/[.,;]\s*$/, '')
        when = line.slice(day.index).trim()
      } else {
        place = line.replace(/[.,;]\s*$/, '')
      }
      continue
    }
    const mapMatch = line.match(MAP_LINE_RE)
    if (mapMatch) {
      geoLine = line
      geoSpec = parseMapLine(mapMatch[1] ?? '', place || placeLine)
      continue
    }
    const whyMatch = line.match(WHY_LINE_RE)
    if (whyMatch) {
      why = (whyMatch[1] ?? '').trim()
      content.push(line)
      continue
    }
    const linksMatch = line.match(LINKS_LINE_RE)
    if (linksMatch) {
      links = (linksMatch[1] ?? '').trim()
      content.push(line)
      continue
    }
    const themesMatch = line.match(THEMES_LINE_RE)
    if (themesMatch) {
      const parsed = (themesMatch[1] ?? '').split(/[,;·|]/).map((item) => item.trim()).filter(Boolean).slice(0, 8)
      if (parsed.length > 0) themes = parsed
      continue
    }
    content.push(line)
  }

  const publishedParts = [placeLine, ...content].filter(Boolean)
  const text = normalizeText(`${index}. ${title}\n${publishedParts.join('\n\n')}`)
  return {
    index,
    title,
    place,
    when,
    placeLine,
    text,
    geoSpec,
    ...(geoLine ? { geoLine } : {}),
    ...(why ? { why } : {}),
    ...(links ? { links } : {}),
    ...(themes ? { themes } : {}),
    ...(photo ? { photo } : {}),
  }
}

function parseMapLine(rest: string, placeLine: string): DocumentGeoSpec {
  const pointMatch = rest.match(POINT_RE)
  if (pointMatch) {
    const lat = Number(pointMatch[1])
    const lon = Number(pointMatch[2])
    if (Number.isFinite(lat) && Number.isFinite(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) {
      return { kind: 'point', lat, lon }
    }
    return { kind: 'none' }
  }
  if (/\b(?:quartiere|neighbourhood|neighborhood|area|quartier)\b/i.test(rest)) return { kind: 'area', place: placeLine }
  return { kind: 'none' }
}

function extractParagraphs(xml: string): XmlParagraph[] {
  const out: XmlParagraph[] = []
  const paragraphRe = /<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g
  let match: RegExpExecArray | null
  while ((match = paragraphRe.exec(xml))) {
    const block = match[0]
    const embeds: string[] = []
    const embedRe = /\br:embed="([^"]+)"/g
    let embed: RegExpExecArray | null
    while ((embed = embedRe.exec(block))) embeds.push(embed[1]!)
    out.push({ text: normalizeText(extractParagraphText(block)), embeds })
  }
  return out
}

function extractParagraphText(block: string): string {
  const parts: string[] = []
  const tokenRe = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab(?:\s[^>]*)?\/>|<w:br(?:\s[^>]*)?\/>/g
  let token: RegExpExecArray | null
  while ((token = tokenRe.exec(block))) {
    if (token[1] !== undefined) parts.push(decodeXmlEntities(token[1]))
    else if (token[0].startsWith('<w:tab')) parts.push('\t')
    else parts.push('\n')
  }
  return parts.join('')
}

function parseRelationships(xml: string): Map<string, string> {
  const map = new Map<string, string>()
  const relRe = /<Relationship\b[^>]*>/g
  let match: RegExpExecArray | null
  while ((match = relRe.exec(xml))) {
    const tag = match[0]
    const id = tag.match(/\bId="([^"]+)"/)?.[1]
    const target = tag.match(/\bTarget="([^"]+)"/)?.[1]
    if (!id || !target || /^https?:/i.test(target)) continue
    map.set(id, target)
  }
  return map
}

function resolveWordTarget(target: string): string {
  const clean = target.replace(/^\/+/, '')
  const base = clean.startsWith('word/') ? clean : `word/${clean}`
  const stack: string[] = []
  for (const part of base.split('/')) {
    if (!part || part === '.') continue
    if (part === '..') stack.pop()
    else stack.push(part)
  }
  return stack.join('/')
}

function decodeXmlEntities(text: string): string {
  return text.replace(/&(#x?[0-9a-f]+|amp|lt|gt|quot|apos);/gi, (whole, entity: string) => {
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      const code = Number.parseInt(entity.slice(2), 16)
      return Number.isFinite(code) ? String.fromCodePoint(code) : whole
    }
    if (entity.startsWith('#')) {
      const code = Number.parseInt(entity.slice(1), 10)
      return Number.isFinite(code) ? String.fromCodePoint(code) : whole
    }
    const named: Record<string, string> = {
      amp: '&',
      lt: '<',
      gt: '>',
      quot: '"',
      apos: "'",
    }
    return named[entity.toLowerCase()] ?? whole
  })
}
