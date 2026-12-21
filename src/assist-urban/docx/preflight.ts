/** Preflight formatting checks for imported DOCX/PDF dossiers.
 *
 *  Runs on the client before publishing, so every curator (Napoli, Beirut,
 *  Damasco, pilot zones) can fix the file without a manual review pass.
 *  It never rewrites the author's text: it only reports actionable issues. */

import type { DramaturgicalZone } from '../pipeline/dramaturgical-zones'
import type { ResolvedStoryGeo } from './geolocate'
import type { DocumentStoryDraft } from './parse'

export type PreflightSeverity = 'error' | 'warning'

export interface BilingualText {
  it: string
  en: string
}

export interface PreflightIssue {
  severity: PreflightSeverity
  code: string
  message: BilingualText
  hint?: BilingualText
  storyIndex?: number
  storyTitle?: string
}

export interface PreflightStoryInput {
  draft: DocumentStoryDraft
  geo?: ResolvedStoryGeo
  themes?: string[]
  area?: string
}

export interface PreflightInput {
  documentTitle?: string
  source: 'docx' | 'pdf'
  stories: PreflightStoryInput[]
  zone: Pick<DramaturgicalZone, 'id' | 'name' | 'city' | 'center' | 'zoom'>
  allowedThemes?: string[]
  maxChars?: number
  maxDistanceKm?: number
}

export interface PreflightStats {
  stories: number
  withTitle: number
  withPlace: number
  withGeo: number
  withPhoto: number
  withThemes: number
  maxChars: number
}

export interface PreflightReport {
  ok: boolean
  errors: number
  warnings: number
  issues: PreflightIssue[]
  stats: PreflightStats
}

const COORD_RE = /[-+]?\d{1,3}[.,]\d{3,}\s*[,;]\s*[-+]?\d{1,3}[.,]\d{3,}/
const STRUCTURAL_WITHOUT_COLON_RE = /^(?:Sulla mappa|On the map|Sur la carte|Perché questo punto|Why this point|Pourquoi ce point|Legami|Links|Liens|Temi|Themes|Thèmes)(?!\s*:)/i
const ALLOWED_PHOTO_TYPES = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp'])

function issue(
  severity: PreflightSeverity,
  code: string,
  message: BilingualText,
  extra: Partial<PreflightIssue> = {},
): PreflightIssue {
  return { severity, code, message, ...extra }
}

function haversineKm(a: [number, number], b: [number, number]): number {
  const rad = (value: number) => (value * Math.PI) / 180
  const dLat = rad(b[0] - a[0])
  const dLon = rad(b[1] - a[1])
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLon / 2) ** 2
  return 6371 * 2 * Math.asin(Math.sqrt(h))
}

export function preflightImportedStories(input: PreflightInput): PreflightReport {
  const {
    documentTitle,
    stories,
    zone,
    allowedThemes,
    maxChars = 4000,
    maxDistanceKm = 25,
  } = input
  const sourceKind = input.source
  const issues: PreflightIssue[] = []
  const stats: PreflightStats = {
    stories: stories.length,
    withTitle: 0,
    withPlace: 0,
    withGeo: 0,
    withPhoto: 0,
    withThemes: 0,
    maxChars: 0,
  }

  if (sourceKind === 'pdf' && stories.length === 0) {
    // handled below with the same generic message
  }
  if (stories.length === 0) {
    issues.push(issue('error', 'doc-no-stories', {
      it: 'Nessuna scheda storia trovata. Il documento deve contenere schede numerate “1. Titolo”, “2. Titolo”, …',
      en: 'No story cards found. The document must contain numbered cards “1. Title”, “2. Title”, …',
    }))
  }
  if (!documentTitle?.trim()) {
    issues.push(issue('warning', 'doc-title-missing', {
      it: 'Titolo del documento mancante: la prima riga prima della scheda 1 dovrebbe contenere il titolo del dossier.',
      en: 'Document title missing: the first line before card 1 should contain the dossier title.',
    }))
  }

  const titleCounts = new Map<string, number[]>()
  for (const story of stories) {
    const key = story.draft.title.trim().toLowerCase()
    if (!key) continue
    const list = titleCounts.get(key) ?? []
    list.push(story.draft.index)
    titleCounts.set(key, list)
  }
  for (const [title, indexes] of titleCounts) {
    if (indexes.length > 1) {
      for (const index of indexes) {
        issues.push(issue('warning', 'story-duplicate-title', {
          it: `Titolo duplicato tra più schede: “${title}”.`,
          en: `Duplicate title across cards: “${title}”.`,
        }, { storyIndex: index }))
      }
    }
  }

  const seenIndexes = new Set<number>()
  const totalPhotos = stories.filter((story) => !!story.draft.photo).length

  stories.forEach((entry, position) => {
    const { draft, geo } = entry
    const index = draft.index
    const title = draft.title.trim()
    const extra = { storyIndex: index, storyTitle: title }
    if (seenIndexes.has(index)) {
      issues.push(issue('error', 'story-numbering-duplicate', {
        it: `Numero di scheda duplicato: ${index}.`,
        en: `Duplicate card number: ${index}.`,
      }, extra))
    }
    seenIndexes.add(index)
    if (index !== position + 1) {
      issues.push(issue('error', 'story-numbering', {
        it: `Numerazione non sequenziale: attesa scheda ${position + 1}, trovata ${index}. Usa “1. Titolo”, “2. Titolo”, … senza salti.`,
        en: `Non-sequential numbering: expected card ${position + 1}, found ${index}. Use “1. Title”, “2. Title”, … without gaps.`,
      }, extra))
    }

    if (!title) {
      issues.push(issue('error', 'story-title-missing', {
        it: 'Titolo della scheda mancante. La riga di intestazione deve essere “N. Titolo”.',
        en: 'Card title missing. The heading line must be “N. Title”.',
      }, extra))
    } else stats.withTitle += 1

    if (!draft.place.trim()) {
      issues.push(issue('error', 'story-place-missing', {
        it: 'Riga del luogo mancante: dopo il titolo serve una riga con il luogo (e il giorno/ora se noti).',
        en: 'Place line missing: after the title add a line with the place (and day/time if known).',
      }, extra))
    } else {
      stats.withPlace += 1
      if (COORD_RE.test(draft.place)) {
        issues.push(issue('error', 'place-has-coordinates', {
          it: 'La riga del luogo contiene coordinate: metti le coordinate solo in “Sulla mappa: punto (lat, lon)”, non nel testo.',
          en: 'The place line contains coordinates: put coordinates only in “On the map: point (lat, lon)”, never in the prose.',
        }, extra))
      }
      if (/^(?:Sulla mappa|On the map|Sur la carte|Perché questo punto|Why this point|Pourquoi ce point|Legami|Links|Liens|Temi|Themes|Thèmes)\s*:/i.test(draft.place)) {
        issues.push(issue('error', 'story-place-reserved-line', {
          it: 'La prima riga dopo il titolo deve essere il luogo: una riga strutturale (“Sulla mappa:”, “Temi:”, …) è stata trovata al posto del luogo.',
          en: 'The first line after the title must be the place: a structural line (“On the map:”, “Themes:”, …) was found instead.',
        }, extra))
      }
    }

    const body = draft.text.split('\n').slice(1).join('\n').trim()
    if (body.length < 20) {
      issues.push(issue('warning', 'story-body-short', {
        it: 'Corpo della storia molto breve (meno di 20 caratteri).',
        en: 'Story body very short (fewer than 20 characters).',
      }, extra))
    }
    if (draft.text.length > maxChars) {
      issues.push(issue('error', 'story-text-too-long', {
        it: `Testo troppo lungo: ${draft.text.length} caratteri (limite ${maxChars}). Accorcia la scheda.`,
        en: `Text too long: ${draft.text.length} characters (limit ${maxChars}). Shorten the card.`,
      }, extra))
    } else if (draft.text.length > maxChars - 300) {
      issues.push(issue('warning', 'story-text-near-limit', {
        it: `Testo vicino al limite: ${draft.text.length}/${maxChars} caratteri.`,
        en: `Text near the limit: ${draft.text.length}/${maxChars} characters.`,
      }, extra))
    }
    stats.maxChars = Math.max(stats.maxChars, draft.text.length)

    const geoSource = geo?.source ?? 'none'
    if (geoSource !== 'none') stats.withGeo += 1
    if (draft.geoSpec.kind === 'point') {
      const { lat, lon } = draft.geoSpec
      if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
        issues.push(issue('error', 'geo-coordinates-invalid', {
          it: 'Coordinate non valide in “Sulla mappa: punto (lat, lon)”. Usa decimali con il punto: punto (40.8456, 14.3288).',
          en: 'Invalid coordinates in “On the map: point (lat, lon)”. Use decimal numbers with a dot: point (40.8456, 14.3288).',
        }, extra))
      } else if (Array.isArray(zone.center) && zone.center.length === 2) {
        const distance = haversineKm(zone.center as [number, number], [lat, lon])
        if (distance > 100) {
          issues.push(issue('error', 'geo-point-too-far', {
            it: `Il punto è a ${Math.round(distance)} km dal centro della zona “${zone.name}”: controlla di aver scelto lo stato/zona giusto o correggi le coordinate.`,
            en: `The point is ${Math.round(distance)} km from the centre of zone “${zone.name}”: check the selected zone or fix the coordinates.`,
          }, extra))
        } else if (distance > maxDistanceKm) {
          issues.push(issue('warning', 'geo-point-far', {
            it: `Il punto è a ${Math.round(distance)} km dal centro zona: verifica che appartenga davvero a questa zona.`,
            en: `The point is ${Math.round(distance)} km from the zone centre: check that it really belongs to this zone.`,
          }, extra))
        }
      }
    } else if (draft.geoSpec.kind === 'area') {
      if (geoSource === 'none') {
        issues.push(issue('warning', 'geo-geocode-failed', {
          it: `“Sulla mappa: quartiere” non ha trovato un luogo per “${draft.place || draft.placeLine}”: aggiungi città/quartiere più riconoscibili o usa un punto.`,
          en: `“On the map: neighbourhood” could not geocode “${draft.place || draft.placeLine}”: add a clearer city/neighbourhood or use a point.`,
          ...(geo?.detail ? { hint: { it: `Dettaglio: ${geo.detail}`, en: `Detail: ${geo.detail}` } } : {}),
        }, extra))
      }
    } else {
      if (draft.geoLine) {
        issues.push(issue('error', 'geo-line-malformed', {
          it: `La riga “${draft.geoLine.slice(0, 70)}” non è riconosciuta: usa “Sulla mappa: punto (lat, lon)” oppure “Sulla mappa: quartiere”.`,
          en: `The line “${draft.geoLine.slice(0, 70)}” is not recognised: use “On the map: point (lat, lon)” or “On the map: neighbourhood”.`,
        }, extra))
      } else {
        issues.push(issue('warning', 'geo-missing', {
          it: 'Nessun riferimento geografico nella scheda: aggiungi “Sulla mappa: punto (lat, lon)” o “Sulla mappa: quartiere”. Senza questa riga la storia non apparirà sulla mappa.',
          en: 'No geographic reference in this card: add “On the map: point (lat, lon)” or “On the map: neighbourhood”. Without it the story will not appear on the map.',
        }, extra))
        const malformed = draft.text.split('\n').find((line) => STRUCTURAL_WITHOUT_COLON_RE.test(line.trim()))
        if (malformed) {
          issues.push(issue('warning', 'structure-line-format', {
            it: `Riga strutturale senza due punti: “${malformed.slice(0, 70)}”. Le righe devono essere “Sulla mappa:”, “Temi:”, “Perché questo punto:”, “Legami:”.`,
            en: `Structural line without colon: “${malformed.slice(0, 70)}”. Lines must be “On the map:”, “Themes:”, “Why this point:”, “Links:”.`,
          }, extra))
        }
      }
    }

    if (draft.geoSpec.kind !== 'none' || geoSource !== 'none') {
      const malformed = draft.text.split('\n').find((line) => STRUCTURAL_WITHOUT_COLON_RE.test(line.trim()))
      if (malformed && !issues.some((item) => item.code === 'structure-line-format' && item.storyIndex === index)) {
        issues.push(issue('warning', 'structure-line-format', {
          it: `Riga strutturale senza due punti: “${malformed.slice(0, 70)}”.`,
          en: `Structural line without colon: “${malformed.slice(0, 70)}”.`,
        }, extra))
      }
    }

    if (draft.themes && draft.themes.length > 8) {
      issues.push(issue('warning', 'themes-too-many', {
        it: 'Più di 8 temi nella riga “Temi:”: verranno usati solo i primi 8.',
        en: 'More than 8 themes in the “Themes:” line: only the first 8 will be kept.',
      }, extra))
    }
    const themeList = entry.themes && entry.themes.length > 0 ? entry.themes : draft.themes ?? []
    if (themeList.length > 0) stats.withThemes += 1
    if (allowedThemes && draft.themes && draft.themes.length > 0) {
      const normalized = new Set(allowedThemes.map((value) => value.toLowerCase()))
      const unknown = draft.themes.filter((value) => !normalized.has(value.trim().toLowerCase()))
      if (unknown.length > 0) {
        issues.push(issue('warning', 'themes-unknown', {
          it: `Temi non presenti nel lessico della zona: ${unknown.join(', ')}. Verranno proposti come temi liberi.`,
          en: `Themes not in the zone vocabulary: ${unknown.join(', ')}. They will be kept as free themes.`,
        }, extra))
      }
    }

    if (draft.photo) {
      if (!ALLOWED_PHOTO_TYPES.has(draft.photo.contentType)) {
        issues.push(issue('error', 'photo-format', {
          it: `Immagine incorporata in formato non supportato (${draft.photo.contentType}): usa JPG, PNG, GIF o WebP.`,
          en: `Embedded image in unsupported format (${draft.photo.contentType}): use JPG, PNG, GIF or WebP.`,
        }, extra))
      }
      if (draft.photo.bytes.length === 0) {
        issues.push(issue('error', 'photo-empty', {
          it: 'Immagine incorporata vuota o illeggibile.',
          en: 'Embedded image is empty or unreadable.',
        }, extra))
      } else stats.withPhoto += 1
    }
  })

  if (totalPhotos > 0 && totalPhotos < stories.length) {
    for (const entry of stories) {
      if (entry.draft.photo) continue
      issues.push(issue('warning', 'photo-missing', {
        it: 'Questa scheda non ha un’immagine incorporata, mentre altre ne hanno una: aggiungi una foto o verifica il file.',
        en: 'This card has no embedded image while other cards do: add a photo or check the file.',
      }, { storyIndex: entry.draft.index, storyTitle: entry.draft.title.trim() }))
    }
  }

  const errors = issues.filter((item) => item.severity === 'error').length
  const warnings = issues.filter((item) => item.severity === 'warning').length
  return { ok: errors === 0, errors, warnings, issues, stats }
}

export function preflightReportText(report: PreflightReport, lang: 'it' | 'en' = 'it'): string {
  const pick = (value: BilingualText) => value[lang]
  const lines = [
    lang === 'it'
      ? `Controllo formattazione — ${report.stats.stories} storie · ${report.errors} errori · ${report.warnings} avvisi`
      : `Formatting check — ${report.stats.stories} stories · ${report.errors} errors · ${report.warnings} warnings`,
  ]
  for (const item of report.issues) {
    const scope = item.storyIndex !== undefined
      ? `${lang === 'it' ? 'Scheda' : 'Card'} ${item.storyIndex}${item.storyTitle ? ` (${item.storyTitle})` : ''}`
      : lang === 'it' ? 'Documento' : 'Document'
    lines.push(`[${item.severity === 'error' ? (lang === 'it' ? 'ERRORE' : 'ERROR') : (lang === 'it' ? 'AVVISO' : 'WARNING')}] ${scope}: ${pick(item.message)}${item.hint ? ` — ${pick(item.hint)}` : ''}`)
  }
  if (report.issues.length === 0) lines.push(lang === 'it' ? 'Nessun problema di formato.' : 'No formatting issues.')
  return lines.join('\n')
}
