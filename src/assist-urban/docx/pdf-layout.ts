/** Pure PDF text-layout reconstruction: turns positioned text items into
 *  paragraphs compatible with the numbered story-card parser. Kept free of
 *  PDF.js so it can be unit-tested. */

import { normalizeText } from '../postproduction/normalize.js'

export interface PdfTextItemLike {
  str?: string
  transform?: number[] | null
  width?: number
  height?: number
  hasEOL?: boolean
}

export interface PdfPageLike {
  width?: number
  height?: number
  items: PdfTextItemLike[]
}

interface PositionedItem {
  str: string
  x: number
  y: number
  width: number
  height: number
}

interface TextLine {
  y: number
  height: number
  items: PositionedItem[]
}

const HEADING_LIKE = /^\s*\d{1,2}[.)]\s+\S/
const STRUCTURAL_RES = [
  /^(?:Sulla mappa|On the map|Sur la carte)\s*:/i,
  /^(?:Perché questo punto|Why this point|Pourquoi ce point)\s*:/i,
  /^(?:Legami|Links|Liens)\s*:/i,
]

export function pdfParagraphsFromPages(pages: PdfPageLike[]): string[] {
  const paragraphs: string[] = []
  for (const page of pages) {
    const lines = linesOfPage(page)
    if (lines.length === 0) continue
    let current: string[] = []
    let previousY: number | null = null
    let previousHeight = lines[0]!.height || 10
    const flush = () => {
      const text = normalizeText(current.join(' ')).trim()
      if (text) paragraphs.push(text)
      current = []
      previousY = null
    }
    for (const line of lines) {
      const text = normalizeText(line.text).trim()
      if (!text) continue
      const own = HEADING_LIKE.test(text) || STRUCTURAL_RES.some((re) => re.test(text))
      const gap = previousY === null ? 0 : previousY - line.y
      const paragraphGap = Math.max(previousHeight, line.height || 10) * 1.65
      if (current.length > 0 && (own || gap > paragraphGap)) flush()
      current.push(text)
      previousY = line.y
      previousHeight = line.height || previousHeight
      if (own) flush()
    }
    flush()
  }
  return paragraphs
}

function linesOfPage(page: PdfPageLike): Array<TextLine & { text: string }> {
  const positioned: PositionedItem[] = []
  for (const item of page.items) {
    const str = typeof item.str === 'string' ? item.str : ''
    if (!str) continue
    const transform = Array.isArray(item.transform) ? item.transform : null
    const x = transform ? Number(transform[4]) : positioned.length * 10
    const y = transform ? Number(transform[5]) : 0
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue
    const height = Number(item.height) || (transform ? Math.abs(Number(transform[3])) : 0) || 10
    positioned.push({
      str,
      x,
      y,
      width: Number.isFinite(Number(item.width)) ? Number(item.width) : 0,
      height: Number.isFinite(height) && height > 0 ? height : 10,
    })
  }
  if (positioned.length === 0) return []
  positioned.sort((a, b) => (Math.abs(b.y - a.y) > 0.5 ? b.y - a.y : a.x - b.x))
  const lines: TextLine[] = []
  for (const item of positioned) {
    const tolerance = Math.max(2, item.height * 0.35)
    let line = lines.find((candidate) => Math.abs(candidate.y - item.y) <= tolerance)
    if (!line) {
      line = { y: item.y, height: item.height, items: [] }
      lines.push(line)
    } else if (item.height > line.height) {
      line.height = item.height
    }
    line.items.push(item)
  }
  lines.sort((a, b) => b.y - a.y)
  return lines.map((line) => ({ ...line, text: joinLineItems(line.items, line.height) }))
}

function joinLineItems(items: PositionedItem[], lineHeight: number): string {
  const sorted = items.slice().sort((a, b) => a.x - b.x)
  let text = ''
  let previousEnd: number | null = null
  for (const item of sorted) {
    if (!item.str) continue
    if (previousEnd !== null) {
      const gap = item.x - previousEnd
      const last = text.slice(-1)
      const first = item.str.slice(0, 1)
      if (gap > Math.max(1, lineHeight * 0.15) && last !== ' ' && first !== ' ') text += ' '
    }
    text += item.str
    previousEnd = item.x + item.width
  }
  return text
}
