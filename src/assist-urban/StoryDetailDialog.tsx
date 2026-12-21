import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { mediaUrl } from './media-url'
import type { MediaRef, PublishedStory } from './story.js'
import type { Strings, UiLang } from './i18n'
import type { StoryPalette } from './dominant-color'
import { themeLabel } from './story-themes'
import { storyAccent } from './story-accent'

interface Props {
  story: PublishedStory
  t: Strings
  ui: UiLang
  palette?: StoryPalette | null
  canDelete?: boolean
  deleting?: boolean
  onDelete?: () => void
  onClose: () => void
}

interface DetailTab {
  code: string
  label: string
  text: string
  available: boolean
  original: boolean
}

function MediaCaption({ media }: { media: MediaRef }) {
  if (!media.caption && !media.timeline) return null
  return (
    <figcaption className="au-detail-media-caption">
      {media.timeline && <span className="au-compare-badge">{media.timeline}</span>}
      {media.caption && <span>{media.caption}</span>}
    </figcaption>
  )
}

export default function StoryDetailDialog({ story, t, ui, palette, canDelete, deleting, onDelete, onClose }: Props) {
  const originalCode = story.lang === 'en' ? 'en' : story.lang === 'fr' ? 'fr' : 'it'
  const tabs = useMemo<DetailTab[]>(() => {
    const codes = ['it', 'en', 'ar']
    if (!codes.includes(originalCode)) codes.unshift(originalCode)
    return codes.map((code) => {
      const original = code === originalCode
      const text = original ? story.text : story.translations?.[code as 'it' | 'en' | 'ar'] ?? ''
      return {
        code,
        label: code.toUpperCase(),
        text,
        available: typeof text === 'string' && text.trim().length > 0,
        original,
      }
    })
  }, [originalCode, story.text, story.translations])

  const initial = useMemo(() => {
    if (ui === 'en') {
      const en = tabs.find((tab) => tab.code === 'en' && tab.available)
      if (en) return en.code
    }
    const original = tabs.find((tab) => tab.original && tab.available)
    if (original) return original.code
    return tabs.find((tab) => tab.available)?.code ?? originalCode
  }, [originalCode, tabs, ui])
  const [activeCode, setActiveCode] = useState(initial)
  const active = tabs.find((tab) => tab.code === activeCode && tab.available) ?? tabs.find((tab) => tab.available) ?? tabs[0]!
  const lines = active.text.split('\n')
  const title = lines.length > 1 ? lines[0]!.trim() : ''
  const body = lines.length > 1 ? lines.slice(1).join('\n').trim() : active.text
  const images = story.media.filter((media) => media.kind === 'image')
  const videos = story.media.filter((media) => media.kind === 'video')
  const audios = story.media.filter((media) => media.kind === 'audio')
  const others = story.media.filter((media) => !['image', 'video', 'audio'].includes(media.kind))
  const rtl = active.code === 'ar'
  const { accent, tint } = storyAccent(story, palette)
  const chromaticStyle = { '--story-accent': accent, '--story-tint': tint } as CSSProperties

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <article
      className="au-detail au-detail-side au-detail-chromatic"
      style={chromaticStyle}
      data-testid="story-detail"
      role="region"
      aria-label={title || t.detailOpen}
    >
      <header className="au-detail-head">
        <div className="au-detail-langs" role="tablist" aria-label={t.detailLanguages}>
          {tabs.map((tab) => (
            <button
              key={tab.code}
              type="button"
              role="tab"
              aria-selected={tab.code === active.code}
              disabled={!tab.available}
              title={tab.available ? undefined : t.detailTranslationMissing}
              data-testid={`detail-lang-${tab.code}`}
              className={`au-chip${tab.code === active.code ? ' on' : ''}`}
              onClick={() => setActiveCode(tab.code)}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <span className="au-wall-id">
          {active.original ? t.detailOriginal : t.detailTranslation}
        </span>
        <button type="button" className="au-chip au-detail-close" data-testid="detail-close" onClick={onClose}>
          {t.detailClose}
        </button>
      </header>

      {title && <h3 className="au-detail-title" data-testid="detail-title">{title}</h3>}

      {images.length > 0 && (
        <div className="au-detail-media" data-testid="detail-images">
          <div className="au-detail-trail-head">
            <span className="au-wall-id">{t.detailPhotoTrail}</span>
            <span className="au-detail-trail-line" />
          </div>
          {images.map((media, index) => (
            <figure
              key={media.id}
              className="au-detail-photo-wrap"
              style={index === 0 && palette
                ? { borderColor: palette.dominant, background: palette.palette[1] ?? palette.dominant }
                : undefined}
            >
              <img
                className="au-detail-photo"
                src={mediaUrl(media.id)}
                alt={media.caption || t.detailPhoto}
                loading="eager"
              />
              <MediaCaption media={media} />
            </figure>
          ))}
        </div>
      )}

      {videos.length > 0 && (
        <div className="au-detail-media" data-testid="detail-videos">
          {videos.map((media) => (
            <figure key={media.id} className="au-detail-video-wrap">
              <video
                className="au-detail-video"
                src={mediaUrl(media.id)}
                controls
                playsInline
                preload="metadata"
                aria-label={media.caption || t.detailVideo}
              />
              <MediaCaption media={media} />
            </figure>
          ))}
        </div>
      )}

      {audios.length > 0 && (
        <div className="au-detail-media" data-testid="detail-audios">
          {audios.map((media) => (
            <figure key={media.id} className="au-detail-audio-card">
              <div className="au-detail-audio-head">
                <span className="au-wall-id">{t.detailAudio}</span>
                {media.timeline && <span className="au-compare-badge">{media.timeline}</span>}
              </div>
              <audio
                className="au-detail-audio"
                src={mediaUrl(media.id)}
                controls
                preload="metadata"
                aria-label={media.caption || t.detailAudio}
              />
              {media.caption && <figcaption>{media.caption}</figcaption>}
            </figure>
          ))}
        </div>
      )}

      <div className="au-detail-body">
        {!active.original && story.translations_status?.[active.code as 'it' | 'en' | 'ar'] === 'unreviewed' && (
          <p className="au-warning" data-testid="translation-unreviewed">{t.detailTranslationUnreviewed}</p>
        )}
        <p
          className="au-detail-text"
          data-testid="detail-text"
          lang={active.code}
          dir={rtl ? 'rtl' : 'ltr'}
        >
          {body}
        </p>
      </div>

      <div className="au-detail-foot">
        {others.length > 0 && (
          <div className="au-detail-media" data-testid="detail-other-media">
            {others.map((media) => (
              <a key={media.id} href={mediaUrl(media.id)} target="_blank" rel="noreferrer">
                {media.caption || media.kind}
              </a>
            ))}
          </div>
        )}

        {palette && (
          <div className="au-detail-palette" aria-label={t.detailPalette}>
            <span className="au-wall-id">{t.detailPalette}</span>
            <span className="au-palette-dots">
              {palette.palette.map((color) => (
                <i key={color} style={{ background: color }} title={color} />
              ))}
            </span>
          </div>
        )}

        {story.themes && story.themes.length > 0 && (
          <div className="au-detail-cats" data-testid="detail-themes">
            <span className="au-wall-id">{t.detailThemesLabel}</span>
            <div className="au-detail-cat-chips">
              {story.themes.map((value) => (
                <span key={value} className="au-cat-chip on">{themeLabel(value, ui)}</span>
              ))}
            </div>
          </div>
        )}

        {(story.chapter || story.area) && (
          <p className="au-meta" data-testid="detail-chapter-area">
            {story.chapter ? `${story.chapter} · ` : ''}{story.area ?? ''}
          </p>
        )}
        <p className="au-meta" data-testid="detail-area">
          {story.geo ? story.geo.index : t.noGeo} · {t.anonymous}: {story.author_pseudonym}
        </p>
        <p className="au-hint">{t.privacy}</p>
        {canDelete && onDelete && (
          <button type="button" className="au-chip au-delete" disabled={deleting} onClick={onDelete}>
            {deleting ? t.deleting : t.deleteStory}
          </button>
        )}
        <button type="button" className="au-chip au-detail-close-bottom" data-testid="detail-close-bottom" onClick={onClose}>
          {t.detailClose}
        </button>
      </div>
      <button type="button" className="au-chip au-detail-fab" data-testid="detail-close-fab" onClick={onClose}>
        {t.detailClose}
      </button>
    </article>
  )
}
