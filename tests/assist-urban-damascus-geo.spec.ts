import { describe, expect, it } from 'vitest'
import {
  extractPlaceMentions,
  geolocateBookStory,
  geolocateDamascusBookStory,
  normalizeBookText,
} from '../src/assist-urban/book/geolocate'
import { DAMASCUS_BOOK_PLACES } from '../src/assist-urban/book/gazetteer'
import { scrubText } from '../src/assist-urban/pipeline/pii'

describe('Damasco book geolocation (place index + literal citation)', () => {
  it('normalises accents and apostrophes while keeping alias matching stable', () => {
    expect(normalizeBookText('Città  Vecchia,  Barada’s')).toBe("citta vecchia, barada's")
  })

  it('anchors a story to a toponym that is literally in the text and in the page index', () => {
    const text = "L'appuntamento è lì dove si mangia il miglior falafel di tutta Damasco. Da Abu Nassif si mangia il miglior falafel."
    const geo = geolocateDamascusBookStory(text, [126, 127, 128])
    expect(geo.place).toBe('Abu Nassif')
    expect(geo.source).toBe('mention+index')
    expect(geo.evidence[0]?.quotes).toContain('Abu Nassif')
    for (const evidence of geo.evidence) {
      for (const quote of evidence.quotes) expect(text).toContain(quote)
    }
  })

  it('uses the place index to break mention ties between overlapping toponyms', () => {
    const text = 'Compravano case a Harasta, e Harasta oggi è distrutta come Jobar. Anche Jobar è distrutta; poi la linea del fronte tra Hajjira e Sitt Zeinab.'
    const geo = geolocateDamascusBookStory(text, [152, 153, 154])
    expect(['Harasta', 'Jobar']).toContain(geo.place)
    expect(geo.source).toBe('mention+index')
  })

  it('prefers the dominant repeated toponym even outside the page index', () => {
    const text = 'La foto del rabbino Hamra nel rione ebraico: il quartiere ebraico di Damasco, Haret el-Yahud, torna a parlare.'
    const geo = geolocateDamascusBookStory(text, [178, 179, 180])
    expect(geo.place).toBe('Haret el-Yahud')
    expect(geo.source).toBe('mention')
  })

  it('recognises the book alias "Sezione Palestina" for Faraa Filastin', () => {
    const text = 'La Sezione Palestina di Damasco si trasforma: filiale del dolore costruita conto terzi.'
    const geo = geolocateDamascusBookStory(text, [209, 210, 211])
    expect(geo.place).toBe('Faraa Filastin')
    expect(geo.source).toBe('mention+index')
    expect(geo.evidence[0]?.quotes[0]).toBe('Sezione Palestina')
  })

  it('never invents a place when no toponym is mentioned; it reports a fallback', () => {
    const text = 'Il suq vive perché trasforma la vicinanza in trasparenza, la reputazione in moneta.'
    const geo = geolocateDamascusBookStory(text, [34, 35, 36], 'Old City')
    expect(geo.place).toBe('Old City')
    expect(geo.source).toBe('fallback')
    expect(geo.confidence).toBeLessThan(0.3)
    expect(geo.evidence).toEqual([])
  })

  it('keeps the repeated city name from beating a specific literal toponym', () => {
    const text = 'Damasco, ancora Damasco, sempre Damasco: ma il falafel migliore è da Abu Nassif, a Damasco. Damasco cambia.'
    const geo = geolocateBookStory(text, { pages: [126, 127, 128], gazetteer: DAMASCUS_BOOK_PLACES })
    expect(geo.place).toBe('Abu Nassif')
    expect(geo.evidence[0]?.quotes).toContain('Abu Nassif')
  })

  it('keeps a street-label title from swallowing the next paragraph during PII scrubbing', () => {
    const scrubbed = scrubText('Damasco non è un mosaico · Straight Street\n\nScontri a mezzo, altre fratture.')
    expect(scrubbed.text).toContain('Straight Street')
    expect(scrubbed.text).toContain('Scontri a mezzo')
  })

  it('returns all literal mentions with counts for the review queue', () => {
    const mentions = extractPlaceMentions('Yarmuk, ancora Yarmuk: il campo di Yarmuk.', DAMASCUS_BOOK_PLACES)
    const yarmuk = mentions.find((entry) => entry.place === 'Yarmuk')
    expect(yarmuk?.count).toBe(3)
    expect(yarmuk?.quotes).toContain('Yarmuk')
  })
})
