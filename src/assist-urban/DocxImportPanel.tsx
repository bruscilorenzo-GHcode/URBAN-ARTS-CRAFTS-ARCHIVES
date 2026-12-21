import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { DramaturgicalZone } from './pipeline/dramaturgical-zones'
import type { Strings, UiLang } from './i18n'
import type { PublishedStory, StoryTranslations, StoryTranslationStatus } from './story.js'
import { detectLanguage } from './postproduction/metadata.js'
import { uploadFile } from './media-upload'
import { parseDocxStories, type DocumentStoryDraft } from './docx/parse'
import { geolocateDocumentStory, type ResolvedStoryGeo } from './docx/geolocate'
import { publishDocumentStory } from './docx/publish'
import { preflightImportedStories, preflightReportText } from './docx/preflight'
import { lookupPilotArea, lookupPilotThemes, lookupPilotTranslations } from './docx/pilot-translations'
import {
  MAX_STORY_THEMES,
  normalizeStoryTheme,
  suggestedThemesForZone,
  themeLabel,
  type SuggestedTheme,
} from './story-themes'

type DraftStatus = 'idle' | 'publishing' | 'published' | 'error'

export const MAX_IMPORT_FILE_BYTES = 100 * 1024 * 1024

interface ImportDraft extends DocumentStoryDraft {
  key: string
  geo: ResolvedStoryGeo
  lang: 'it' | 'en' | 'fr'
  translations?: StoryTranslations
  translationsStatus?: StoryTranslationStatus
  themes: string[]
  area: string
  thumbUrl?: string
  status: DraftStatus
  error?: string
}

interface Props {
  t: Strings
  ui: UiLang
  zone: DramaturgicalZone
  onPublished: (story: PublishedStory, editToken: string) => void
}

export default function DocxImportPanel({ t, ui, zone, onPublished }: Props) {
  const inputRef = useRef<HTMLInputElement | null>(null)
  const urlsRef = useRef<string[]>([])
  const runRef = useRef(0)
  const authorRef = useRef('')
  const suggestions: SuggestedTheme[] = suggestedThemesForZone(zone.id)
  const [drafts, setDrafts] = useState<ImportDraft[]>([])
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const [loading, setLoading] = useState(false)
  const [stage, setStage] = useState('')
  const [publishing, setPublishing] = useState(false)
  const [consent, setConsent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [sourceKind, setSourceKind] = useState<'docx' | 'pdf'>('docx')
  const [docTitle, setDocTitle] = useState('')

  const releaseUrls = useCallback(() => {
    for (const url of urlsRef.current) URL.revokeObjectURL(url)
    urlsRef.current = []
  }, [])

  useEffect(() => () => releaseUrls(), [releaseUrls])

  const reset = useCallback(() => {
    runRef.current += 1
    releaseUrls()
    setDrafts([])
    setSelected(new Set())
    setError(null)
    setNotice(null)
    setLoading(false)
    setPublishing(false)
    setConsent(false)
    setDocTitle('')
    authorRef.current = ''
  }, [releaseUrls])

  const handleFile = useCallback(async (file: File | null | undefined) => {
    if (!file) return
    reset()
    const run = runRef.current
    authorRef.current = `doc_${run}_${crypto.randomUUID().slice(0, 12)}`
    setError(null)
    const lowerName = file.name.toLowerCase()
    const isPdf = lowerName.endsWith('.pdf')
    const isDocx = lowerName.endsWith('.docx')
    setSourceKind(isPdf ? 'pdf' : 'docx')
    if (!isDocx && !isPdf) {
      setError(t.importNotDocx)
      return
    }
    if (file.size > MAX_IMPORT_FILE_BYTES) {
      setError(t.importTooLarge)
      return
    }
    setLoading(true)
    setStage(t.importParsing)
    try {
      const bytes = new Uint8Array(await file.arrayBuffer())
      const parsed = isPdf
        ? await (await import('./docx/pdf')).parsePdfStories(bytes)
        : await parseDocxStories(bytes)
      if (runRef.current !== run) return
      setDocTitle(parsed.title)
      setStage(t.importGeocoding)
      const next: ImportDraft[] = []
      for (const draft of parsed.stories) {
        const geo = await geolocateDocumentStory(draft, { zoneCenter: zone.center, city: zone.city })
        if (runRef.current !== run) return
        let thumbUrl: string | undefined
        if (draft.photo) {
          thumbUrl = URL.createObjectURL(new Blob([draft.photo.bytes as unknown as BlobPart], { type: draft.photo.contentType }))
          urlsRef.current.push(thumbUrl)
        }
        const translations = lookupPilotTranslations(draft)
        const pilotThemes = lookupPilotThemes(draft)
        const parsedThemes = draft.themes?.length
          ? draft.themes.map((value) => normalizeStoryTheme(value, suggestions)).filter((value): value is string => !!value)
          : []
        const themes = [...new Set(parsedThemes.length > 0 ? parsedThemes : (pilotThemes ?? []))].slice(0, MAX_STORY_THEMES)
        const placeArea = draft.place.replace(/^[^,]+,\s*/, '').replace(/[.;]+$/, '').trim().slice(0, 60)
        const area = lookupPilotArea(draft) ?? placeArea
        const translationsStatus: StoryTranslationStatus = translations
          ? {
            ...(translations.en ? { en: 'unreviewed' as const } : {}),
            ...(translations.ar ? { ar: 'unreviewed' as const } : {}),
          }
          : {}
        next.push({
          ...draft,
          key: `import_${draft.index}_${run}`,
          geo,
          lang: detectLanguage(draft.text, 'it').lang,
          ...(translations ? { translations } : {}),
          ...(Object.keys(translationsStatus).length > 0 ? { translationsStatus } : {}),
          themes,
          area,
          ...(thumbUrl ? { thumbUrl } : {}),
          status: 'idle',
        })
      }
      setDrafts(next)
      setSelected(new Set(next.map((draft) => draft.key)))
      setNotice(null)
    } catch (failure) {
      if (runRef.current !== run) return
      const message = failure instanceof Error ? failure.message : t.importFailed
      setError(/no numbered story cards/i.test(message) ? t.importNoStories : message)
    } finally {
      if (runRef.current === run) setLoading(false)
    }
  }, [reset, suggestions, t, zone.center, zone.city])

  const toggle = useCallback((key: string) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }, [])

  const selectAll = useCallback(() => {
    setSelected(new Set(drafts.map((draft) => draft.key)))
  }, [drafts])

  const toggleDraftTheme = useCallback((key: string, value: string) => {
    setDrafts((prev) => prev.map((draft) => {
      if (draft.key !== key) return draft
      const has = draft.themes.includes(value)
      const themes = has
        ? draft.themes.filter((theme) => theme !== value)
        : draft.themes.length >= MAX_STORY_THEMES ? draft.themes : [...draft.themes, value]
      return { ...draft, themes }
    }))
  }, [])

  const addDraftTheme = useCallback((key: string, raw: string) => {
    const normalized = normalizeStoryTheme(raw, suggestions)
    if (!normalized) return
    setDrafts((prev) => prev.map((draft) => {
      if (draft.key !== key) return draft
      if (draft.themes.includes(normalized) || draft.themes.length >= MAX_STORY_THEMES) return draft
      return { ...draft, themes: [...draft.themes, normalized] }
    }))
  }, [suggestions])

  const chosen = drafts.filter((draft) => selected.has(draft.key) && draft.status !== 'published')
  const points = drafts.filter((draft) => draft.geo.source === 'document').length
  const areas = drafts.filter((draft) => draft.geo.source === 'geocode').length
  const pending = drafts.filter((draft) => draft.geo.source === 'none').length
  const publishedCount = drafts.filter((draft) => draft.status === 'published').length
  const preflight = useMemo(() => drafts.length === 0 ? null : preflightImportedStories({
    documentTitle: docTitle,
    source: sourceKind,
    stories: drafts.map((draft) => ({ draft, geo: draft.geo, themes: draft.themes, area: draft.area })),
    zone,
    allowedThemes: suggestions.map((theme) => theme.id),
  }), [docTitle, drafts, sourceKind, suggestions, zone])
  const blocking = preflight?.errors ?? 0

  const downloadReport = useCallback(() => {
    if (!preflight) return
    const text = preflightReportText(preflight, ui === 'en' ? 'en' : 'it')
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `controllo-formato-${zone.id}.txt`
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }, [preflight, ui, zone.id])

  const publish = useCallback(async () => {
    const targets = drafts.filter((draft) => selected.has(draft.key) && draft.status !== 'published')
    if (targets.length === 0 || !consent) return
    setPublishing(true)
    setError(null)
    setNotice(null)
    let done = 0
    let failed = 0
    for (const target of targets) {
      setDrafts((prev) => prev.map((draft) => draft.key === target.key
        ? { ...draft, status: 'publishing', error: undefined }
        : draft))
      try {
        const result = await publishDocumentStory(target, {
          dz: zone.id,
          consent: { geo_mode: 'grid', allow_dispatch: true },
          upload: (blob, contentType) => uploadFile(blob.type ? blob : new Blob([blob], { type: contentType })),
          authorRef: authorRef.current || undefined,
        })
        done += 1
        setDrafts((prev) => prev.map((draft) => draft.key === target.key
          ? { ...draft, status: 'published', error: undefined }
          : draft))
        setSelected((prev) => {
          const next = new Set(prev)
          next.delete(target.key)
          return next
        })
        onPublished(result.story, result.editToken ?? '')
      } catch (failure) {
        failed += 1
        const message = failure instanceof Error ? failure.message : t.importFailed
        setDrafts((prev) => prev.map((draft) => draft.key === target.key
          ? { ...draft, status: 'error', error: message }
          : draft))
      }
    }
    if (failed > 0) setError(`${t.importFailed}: ${failed}`)
    if (done > 0) setNotice(t.importPublished(done))
    setPublishing(false)
  }, [consent, drafts, onPublished, selected, t, zone.id])

  return (
    <div className="au-card" id="au-import" data-testid="docx-panel">
      <h2>{t.importTitle}</h2>
      <p className="au-hint">{t.importHint}</p>
      <div className="au-row au-tight">
        <input
          ref={inputRef}
          type="file"
          hidden
          accept=".docx,.pdf,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          data-testid="docx-input"
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            void handleFile(file)
          }}
        />
        <button type="button" className="au-chip" data-testid="docx-pick" disabled={loading || publishing} onClick={() => inputRef.current?.click()}>
          {t.importBtn}
        </button>
        {drafts.length > 0 && !publishing && (
          <button type="button" className="au-chip" onClick={reset}>{t.importClear}</button>
        )}
      </div>
      {loading && <p className="au-hint" data-testid="docx-loading">{stage}</p>}
      {error && <p className="au-error" data-testid="docx-error">{error}</p>}
      {notice && <p className="au-hint au-zone-notice" data-testid="docx-notice">{notice}</p>}
      {drafts.length > 0 && (
        <>
          <p className="au-hint" data-testid="docx-summary">
            {t.importSummary(drafts.length, points, areas, pending)}
          </p>
          {preflight && (
            <div
              className={`au-preflight${preflight.errors > 0 ? ' has-errors' : preflight.warnings > 0 ? ' has-warnings' : ' is-ok'}`}
              data-testid="import-preflight"
            >
              <div className="au-preflight-head">
                <b>{t.importPreflightTitle}</b>
                <span className="au-media-label" data-testid="import-preflight-counts">
                  {t.importPreflightCounts(preflight.errors, preflight.warnings)}
                </span>
                <button type="button" className="au-chip" data-testid="import-preflight-download" onClick={downloadReport}>
                  {t.importPreflightDownload}
                </button>
              </div>
              {preflight.issues.length === 0
                ? <p className="au-hint" data-testid="import-preflight-ok">{t.importPreflightOk}</p>
                : (
                  <ul className="au-preflight-list">
                    {preflight.issues.map((item, issueIndex) => (
                      <li
                        key={`${item.code}-${item.storyIndex ?? 'doc'}-${issueIndex}`}
                        className={`au-preflight-issue ${item.severity}`}
                        data-code={item.code}
                      >
                        <span className="au-preflight-scope">
                          {item.storyIndex !== undefined
                            ? `${t.importPreflightCard(item.storyIndex)}${item.storyTitle ? ` · ${item.storyTitle}` : ''}`
                            : t.importPreflightDoc}
                        </span>
                        <span>{ui === 'en' ? item.message.en : item.message.it}</span>
                        {item.hint && <small>{ui === 'en' ? item.hint.en : item.hint.it}</small>}
                      </li>
                    ))}
                  </ul>
                )}
              {preflight.errors > 0 && (
                <p className="au-error" data-testid="import-preflight-blocked">{t.importPreflightBlocked}</p>
              )}
            </div>
          )}
          <ul className="au-import-list">
            {drafts.map((draft) => (
              <li
                key={draft.key}
                className={`au-import-row${draft.status === 'published' ? ' done' : ''}${preflight?.issues.some((item) => item.severity === 'error' && item.storyIndex === draft.index) ? ' has-error' : preflight?.issues.some((item) => item.storyIndex === draft.index) ? ' has-warning' : ''}`}
                data-testid={`docx-story-${draft.index}`}
              >
                <label className="au-import-check">
                  <input
                    type="checkbox"
                    checked={selected.has(draft.key)}
                    disabled={draft.status === 'published' || publishing}
                    data-testid={`docx-select-${draft.index}`}
                    onChange={() => toggle(draft.key)}
                  />
                  <b>{draft.index}. {draft.title}</b>
                </label>
                <div className="au-import-body">
                  {draft.thumbUrl && <img className="au-import-thumb" src={draft.thumbUrl} alt={t.importPhoto} loading="lazy" />}
                  <div className="au-import-text">
                    <span className="au-wall-mood">{draft.placeLine}</span>
                    <p className="au-import-excerpt">{draft.text.length > 240 ? `${draft.text.slice(0, 240)}…` : draft.text}</p>
                    <span className="au-wall-id" data-testid={`docx-geo-${draft.index}`}>
                      {draft.geo.source === 'document'
                        ? t.importGeoPoint
                        : draft.geo.source === 'geocode'
                          ? t.importGeoArea
                          : t.importGeoNone}
                      {draft.geo.source === 'geocode' && draft.geo.query ? ` · ${draft.geo.query}` : ''}
                      {draft.geo.index ? ` · ${draft.geo.index}` : ''}
                    </span>
                    <div className="au-import-themes" data-testid={`docx-themes-${draft.index}`} title={t.storyThemesHint}>
                      <span className="au-media-label">{t.storyThemesLabel}</span>
                      <select
                        className="au-theme-suggest"
                        value=""
                        aria-label={t.storyThemesSuggested}
                        disabled={draft.status === 'published' || publishing}
                        onChange={(event) => {
                          const value = event.target.value
                          if (value) toggleDraftTheme(draft.key, value)
                          event.target.value = ''
                        }}
                      >
                        <option value="">{t.storyThemesSuggested}</option>
                        {suggestions.filter((theme) => !draft.themes.includes(theme.id)).map((theme) => (
                          <option key={theme.id} value={theme.id}>{themeLabel(theme.id, ui, suggestions)}</option>
                        ))}
                      </select>
                      <input
                        type="text"
                        className="au-theme-input"
                        placeholder={t.themeAddPh}
                        maxLength={60}
                        disabled={draft.status === 'published' || publishing}
                        data-testid={`docx-theme-input-${draft.index}`}
                        onKeyDown={(event) => {
                          if (event.key !== 'Enter' && event.key !== ',') return
                          event.preventDefault()
                          addDraftTheme(draft.key, event.currentTarget.value)
                          event.currentTarget.value = ''
                        }}
                      />
                      {draft.themes.map((value) => (
                        <button
                          key={value}
                          type="button"
                          className="au-cat-chip on"
                          disabled={draft.status === 'published' || publishing}
                          title={t.deleteStory}
                          onClick={() => toggleDraftTheme(draft.key, value)}
                        >
                          {themeLabel(value, ui, suggestions)} ×
                        </button>
                      ))}
                    </div>
                    {draft.status === 'publishing' && <span className="au-wall-id"> · {t.importPublishing}</span>}
                    {draft.status === 'published' && <span className="au-wall-id"> · ✓ {t.importRowPublished}</span>}
                    {draft.status === 'error' && draft.error && <p className="au-error">{draft.error}</p>}
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <div className="au-row au-tight">
            <button type="button" className="au-chip" disabled={publishing} onClick={selectAll}>{t.importSelectAll}</button>
            <span className="au-media-label">{publishedCount > 0 ? t.importPublished(publishedCount) : ''}</span>
          </div>
          <label className="au-import-consent">
            <input
              type="checkbox"
              checked={consent}
              disabled={publishing}
              data-testid="docx-consent"
              onChange={(event) => setConsent(event.target.checked)}
            />
            <span>{t.importConsent}</span>
          </label>
          <div className="au-row">
            <button
              type="button"
              className="au-submit"
              data-testid="docx-publish"
              disabled={publishing || loading || !consent || chosen.length === 0 || blocking > 0}
              onClick={() => void publish()}
            >
              {publishing ? t.importPublishing : t.importPublish(chosen.length)}
            </button>
          </div>
        </>
      )}
    </div>
  )
}
