import { describe, expect, it } from 'vitest'
import { pdfParagraphsFromPages, type PdfPageLike } from '../src/assist-urban/docx/pdf-layout'
import { buildStoriesFromParagraphs } from '../src/assist-urban/docx/parse'

function wordsLine(words: string[], y: number, height = 12): PdfPageLike['items'] {
  let x = 40
  return words.map((word) => {
    const item = { str: word, transform: [1, 0, 0, height, x, y], width: word.length * 5.5, height }
    x += word.length * 5.5 + 3
    return item
  })
}

function linesPage(lines: Array<[string, number]>): PdfPageLike {
  const items: PdfPageLike['items'] = []
  for (const [text, y] of lines) items.push(...wordsLine(text.split(' '), y))
  return { width: 595, height: 842, items }
}

describe('PDF text layout reconstruction', () => {
  it('rebuilds paragraphs from line spacing and keeps card markers separate', () => {
    const page = linesPage([
      ['Varchi. Dieci soglie di Beirut', 763],
      ['1. La piazza', 700],
      ['Beirut, piazza dei Martiri. Venerdì 6 novembre, ore 10.31.', 676],
      ['Prima riga del corpo della storia', 640],
      ['seconda riga del corpo della storia.', 628],
      ['Perché questo punto: un passaggio segreto.', 604],
      ['Sulla mappa: punto (33.8932, 35.5058). Originale: IMG_x.jpg', 580],
    ])
    const paragraphs = pdfParagraphsFromPages([page])
    expect(paragraphs).toEqual([
      'Varchi. Dieci soglie di Beirut',
      '1. La piazza',
      'Beirut, piazza dei Martiri. Venerdì 6 novembre, ore 10.31.',
      'Prima riga del corpo della storia seconda riga del corpo della storia.',
      'Perché questo punto: un passaggio segreto.',
      'Sulla mappa: punto (33.8932, 35.5058). Originale: IMG_x.jpg',
    ])

    const parsed = buildStoriesFromParagraphs(paragraphs.map((text) => ({ text, embeds: [] })))
    expect(parsed.stories).toHaveLength(1)
    expect(parsed.stories[0]).toMatchObject({ index: 1, title: 'La piazza', geoSpec: { kind: 'point', lat: 33.8932, lon: 35.5058 } })
    expect(parsed.stories[0]!.text).not.toContain('Sulla mappa')
    expect(parsed.stories[0]!.text).not.toContain('IMG_x.jpg')
    expect(parsed.stories[0]!.text).toContain('Prima riga del corpo della storia seconda riga del corpo della storia.')
  })

  it('rebuilds words separated only by horizontal gaps and splits pages', () => {
    const page: PdfPageLike = {
      width: 595,
      height: 842,
      items: [
        { str: '1.', transform: [1, 0, 0, 10, 40, 700], width: 10, height: 10 },
        { str: 'Title', transform: [1, 0, 0, 10, 56, 700], width: 25, height: 10 },
        { str: 'Body', transform: [1, 0, 0, 10, 40, 660], width: 25, height: 10 },
        { str: 'continues', transform: [1, 0, 0, 10, 70, 660], width: 45, height: 10 },
      ],
    }
    const paragraphs = pdfParagraphsFromPages([page, { width: 595, height: 842, items: [{ str: 'Second page paragraph', transform: [1, 0, 0, 10, 40, 700], width: 100, height: 10 }] }])
    expect(paragraphs).toContain('1. Title')
    expect(paragraphs).toContain('Body continues')
    expect(paragraphs).toContain('Second page paragraph')
  })

  it('supports English card markers and photo embeds supplied by the PDF layer', () => {
    const parsed = buildStoriesFromParagraphs([
      { text: 'Dossier' },
      { text: '1. The square' },
      { text: "Beirut, Martyrs' Square. Friday 6 November, 10.31.", embeds: ['pdf:1'] },
      { text: 'Body line.' },
      { text: 'Why this point: a threshold.' },
      { text: 'Links: 2' },
      { text: 'On the map: point (33.8932, 35.5058). Original: IMG.jpg' },
    ], (embed) => embed === 'pdf:1' ? { contentType: 'image/jpeg', bytes: new Uint8Array([0xff, 0xd8]) } : undefined)
    expect(parsed.stories).toHaveLength(1)
    expect(parsed.stories[0]!.geoSpec).toEqual({ kind: 'point', lat: 33.8932, lon: 35.5058 })
    expect(parsed.stories[0]!.photo?.contentType).toBe('image/jpeg')
    expect(parsed.stories[0]!.text).toContain('Why this point: a threshold.')
    expect(parsed.stories[0]!.text).toContain('Links: 2')
    expect(parsed.stories[0]!.text).not.toContain('On the map')
  })

  it('throws when no numbered cards are found', () => {
    expect(() => buildStoriesFromParagraphs([{ text: 'Just prose' }])).toThrow(/no numbered story cards/)
  })
})
