import { useEffect, useMemo, useState } from 'react'
import { mediaUrl } from './media-url'
import type { PublishedStory } from './story.js'
import type { Strings, UiLang } from './i18n'
import type { DramaturgicalZone } from './pipeline/dramaturgical-zones'
import {
  allThemeOptions,
  emptyThemeFilters,
  filterStoriesByThemes,
  themeCounts,
  themeLabel,
  type SuggestedTheme,
  type ThemeFilters,
} from './story-themes'

interface Props {
  ui: UiLang
  t: Strings
  zone: DramaturgicalZone
  stories: PublishedStory[]
  suggestedThemes: SuggestedTheme[]
  canCurate?: boolean
  deletingId?: string | null
  onDeleteStory?: (story: PublishedStory) => void
  onBack: () => void
  onSelectStory: (storyId: string) => void
}

export default function ArchiveView({ ui, t, zone, stories, suggestedThemes, canCurate, deletingId, onDeleteStory, onBack, onSelectStory }: Props) {
  const [filters, setFilters] = useState<ThemeFilters>(() => emptyThemeFilters())
  const [limit, setLimit] = useState(50)

  const options = useMemo(() => allThemeOptions(stories, suggestedThemes), [stories, suggestedThemes])
  const counts = useMemo(() => themeCounts(stories, options), [options, stories])
  const filtered = useMemo(() => filterStoriesByThemes(stories, filters), [filters, stories])
  useEffect(() => { setLimit(50) }, [filters])
  const visible = filtered.slice(0, limit)
  const active = filters.text.trim() !== ''
    || filters.chapter !== ''
    || filters.themeIds.length > 0
    || filters.untagged
    || filters.mediaKind !== ''
    || filters.geo !== ''
    || filters.lang !== ''
  const languages = useMemo(() => [...new Set(stories.map((story) => story.lang))].sort(), [stories])
  const chapters = useMemo(() => {
    const seen = new Set<string>()
    const out: string[] = []
    for (const story of stories) {
      const value = story.chapter?.trim()
      if (!value || seen.has(value)) continue
      seen.add(value)
      out.push(value)
    }
    return out
  }, [stories])

  const toggleFilterTheme = (id: string) => {
    setFilters((prev) => ({
      ...prev,
      themeIds: prev.themeIds.includes(id)
        ? prev.themeIds.filter((candidate) => candidate !== id)
        : [...prev.themeIds, id],
    }))
  }

  return (
    <section className="au-archive" data-testid="archive-view">
      <header className="au-archive-head">
        <button type="button" className="au-chip" data-testid="archive-back" onClick={onBack}>{t.archiveBack}</button>
        <p className="au-eyebrow">{zone.label} · {zone.city}</p>
        <h1>{t.archiveTitle}</h1>
        <p className="au-lede">{t.archiveLede}</p>
      </header>

      <div className="au-archive-filters">
        <input
          type="search"
          className="au-archive-search"
          value={filters.text}
          maxLength={200}
          placeholder={t.archiveSearchPlaceholder}
          data-testid="archive-search"
          onChange={(event) => setFilters((prev) => ({ ...prev, text: event.target.value }))}
        />
        <div className="au-archive-cats">
          <span className="au-media-label">{t.storyThemesLabel}</span>
          {options.map((theme) => {
            const on = filters.themeIds.includes(theme.id)
            return (
              <button
                key={theme.id}
                type="button"
                className={`au-cat-chip${on ? ' on' : ''}`}
                aria-pressed={on}
                data-testid={`archive-cat-${theme.id}`}
                onClick={() => toggleFilterTheme(theme.id)}
              >
                {themeLabel(theme.id, ui, options)} ({counts[theme.id] ?? 0})
              </button>
            )
          })}
          <button
            type="button"
            className={`au-cat-chip${filters.untagged ? ' on' : ''}`}
            aria-pressed={filters.untagged}
            data-testid="archive-cat-untagged"
            onClick={() => setFilters((prev) => ({ ...prev, untagged: !prev.untagged }))}
          >
            {t.archiveUntagged} ({counts.__untagged ?? 0})
          </button>
        </div>
        <p className="au-hint">{t.archiveThemesHint}</p>
        <div className="au-archive-selects">
          {chapters.length > 0 && (
            <label>{t.archiveFilterChapter}
              <select
                value={filters.chapter}
                data-testid="archive-chapter"
                onChange={(event) => setFilters((prev) => ({ ...prev, chapter: event.target.value }))}
              >
                <option value="">{t.archiveAllChapters}</option>
                {chapters.map((chapter) => <option key={chapter} value={chapter}>{chapter}</option>)}
              </select>
            </label>
          )}
          <label>{t.archiveFilterMedia}
            <select
              value={filters.mediaKind}
              data-testid="archive-media"
              onChange={(event) => setFilters((prev) => ({ ...prev, mediaKind: event.target.value as ThemeFilters['mediaKind'] }))}
            >
              <option value="">{t.archiveAllMedia}</option>
              <option value="image">{t.archiveMediaImage}</option>
              <option value="video">{t.archiveMediaVideo}</option>
              <option value="audio">{t.archiveMediaAudio}</option>
              <option value="text">{t.archiveMediaText}</option>
            </select>
          </label>
          <label>{t.archiveFilterGeo}
            <select
              value={filters.geo}
              data-testid="archive-geo"
              onChange={(event) => setFilters((prev) => ({ ...prev, geo: event.target.value as ThemeFilters['geo'] }))}
            >
              <option value="">{t.archiveGeoAll}</option>
              <option value="geo">{t.archiveGeoWith}</option>
              <option value="nogeo">{t.archiveGeoWithout}</option>
            </select>
          </label>
          <label>{t.archiveFilterLang}
            <select
              value={filters.lang}
              data-testid="archive-lang"
              onChange={(event) => setFilters((prev) => ({ ...prev, lang: event.target.value }))}
            >
              <option value="">{t.archiveLangAll}</option>
              {languages.map((language) => <option key={language} value={language}>{language}</option>)}
            </select>
          </label>
          {active && (
            <button type="button" className="au-chip" data-testid="archive-clear" onClick={() => setFilters(emptyThemeFilters())}>
              {t.archiveClear}
            </button>
          )}
        </div>
      </div>

      <p className="au-archive-count" data-testid="archive-count">{t.archiveResults(filtered.length, stories.length)}</p>

      {filtered.length === 0 && <p className="au-hint">{t.archiveEmpty}</p>}
      <ul className="au-archive-list">
        {visible.map((story) => (
          <ArchiveRow
            key={story.id}
            story={story}
            ui={ui}
            t={t}
            suggestions={options}
            canCurate={canCurate}
            deleting={deletingId === story.id}
            onDelete={onDeleteStory ? () => onDeleteStory(story) : undefined}
            onOpen={() => onSelectStory(story.id)}
          />
        ))}
      </ul>
      {filtered.length > visible.length && (
        <div className="au-row au-tight">
          <button type="button" className="au-chip" data-testid="archive-more" onClick={() => setLimit((value) => value + 50)}>
            {t.archiveShowMore(filtered.length - visible.length)}
          </button>
        </div>
      )}
    </section>
  )
}

function ArchiveRow({
  story,
  ui,
  t,
  suggestions,
  canCurate,
  deleting,
  onDelete,
  onOpen,
}: {
  story: PublishedStory
  ui: UiLang
  t: Strings
  suggestions: SuggestedTheme[]
  canCurate?: boolean
  deleting?: boolean
  onDelete?: () => void
  onOpen: () => void
}) {
  const image = story.media.find((media) => media.kind === 'image')
  const lines = story.text.split('\n')
  const title = lines[0]?.trim() ?? ''
  const excerpt = (lines.length > 1 ? lines.slice(1).join(' ') : story.text).replace(/\s+/g, ' ').trim()
  const translationLangs = story.translations ? Object.keys(story.translations).filter((key) => story.translations?.[key as 'it' | 'en' | 'ar']) : []
  const themes = (story.themes ?? []).map((value) => themeLabel(value, ui, suggestions))

  return (
    <li className="au-archive-row" data-testid={`archive-row-${story.id}`} onClick={onOpen}>
      <div className="au-archive-thumbwrap">
        {image
          ? <img className="au-archive-thumb" src={mediaUrl(image.id)} alt="" loading="lazy" />
          : <span className="au-archive-kind">{story.media[0]?.kind ?? 'text'}</span>}
      </div>
      <div className="au-archive-main">
        <b className="au-archive-title">{title || excerpt.slice(0, 80)}</b>
        {title && excerpt && <p className="au-archive-excerpt">{excerpt}</p>}
        <div className="au-archive-meta">
          <span>{story.ts.slice(0, 16).replace('T', ' ')}</span>
          <span>{story.geo ? story.geo.index : t.noGeo}</span>
          {story.chapter && <span>{story.chapter}</span>}
          {story.area && <span>{story.area}</span>}
          <span>{story.lang}{translationLangs.length > 0 ? ` · ${translationLangs.map((lang) => lang.toUpperCase()).join('/')}` : ''}</span>
          {story.media.length > 0 && <span>{story.media.map((media) => media.kind).join(' · ')}</span>}
        </div>
      </div>
      <div className="au-archive-tags">
        {themes.length > 0
          ? themes.map((label) => <span key={label} className="au-theme-pill">{label}</span>)
          : <span className="au-archive-kind">{t.archiveUntagged}</span>}
        {canCurate && onDelete && (
          <button
            type="button"
            className="au-chip au-delete"
            disabled={deleting}
            data-testid={`archive-delete-${story.id}`}
            onClick={(event) => { event.stopPropagation(); onDelete() }}
          >
            {deleting ? t.deleting : t.deleteStory}
          </button>
        )}
      </div>
    </li>
  )
}
