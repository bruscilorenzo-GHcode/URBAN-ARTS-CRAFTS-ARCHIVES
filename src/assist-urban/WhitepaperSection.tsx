import { useState } from 'react'
import type { Strings, UiLang } from './i18n'
import { WHITEPAPER, whitepaperFile } from './whitepaper'

interface Props {
  t: Strings
  ui: UiLang
}

export default function WhitepaperSection({ t, ui }: Props) {
  const [expanded, setExpanded] = useState(false)
  const [reader, setReader] = useState(false)
  const file = whitepaperFile(ui)
  const other: UiLang = ui === 'it' ? 'en' : 'it'
  const hasOther = WHITEPAPER.available.includes(other)
  const difficulties: [string, string][] = [
    [t.whitepaperDiffSaturation, t.whitepaperDiffSaturationDesc],
    [t.whitepaperDiffStaging, t.whitepaperDiffStagingDesc],
    [t.whitepaperDiffAccess, t.whitepaperDiffAccessDesc],
    [t.whitepaperDiffExtractive, t.whitepaperDiffExtractiveDesc],
  ]
  const does = [t.whitepaperDoes1, t.whitepaperDoes2, t.whitepaperDoes3, t.whitepaperDoes4]
  const doesNot = [t.whitepaperDoesNot1, t.whitepaperDoesNot2, t.whitepaperDoesNot3, t.whitepaperDoesNot4]

  return (
    <section className={`au-whitepaper${expanded ? ' open' : ''}`} id="au-whitepaper" data-testid="whitepaper">
      <div className="au-wp-bar">
        <div className="au-wp-bar-title">
          <p className="au-eyebrow">{t.whitepaperEyebrow}</p>
          <span className="au-wp-bar-name">{t.whitepaperTitle}</span>
        </div>
        <div className="au-wp-bar-actions">
          <a
            className="au-chip"
            href={whitepaperFile(ui)}
            target="_blank"
            rel="noreferrer"
            download
            data-testid="whitepaper-download"
          >
            {t.whitepaperDownload} · {ui.toUpperCase()}
          </a>
          <button
            type="button"
            className={`au-chip${expanded ? ' on' : ''}`}
            data-testid="whitepaper-toggle"
            aria-expanded={expanded}
            onClick={() => {
              if (expanded) setReader(false)
              setExpanded(!expanded)
            }}
          >
            {expanded ? t.whitepaperBoxClose : t.whitepaperBoxOpen}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="au-wp-content">
          <div className="au-wp-cover">
            <h2>{t.whitepaperTitle}</h2>
            <p className="au-wp-lede">{t.whitepaperLede}</p>
            <p className="au-wp-meta">{t.whitepaperMeta} · {WHITEPAPER.version}</p>
            <div className="au-row au-tight">
              <button
                type="button"
                className="au-submit au-wp-read"
                data-testid="whitepaper-read"
                aria-expanded={reader}
                onClick={() => setReader((value) => !value)}
              >
                {reader ? t.whitepaperClose : t.whitepaperOpen}
              </button>
              <a className="au-chip au-wp-chip" href={whitepaperFile(ui)} target="_blank" rel="noreferrer" download>
                {t.whitepaperDownload} · {ui.toUpperCase()}
              </a>
              {hasOther && (
                <a className="au-chip au-wp-chip" href={whitepaperFile(other)} target="_blank" rel="noreferrer" download>
                  {other === 'it' ? t.whitepaperIt : t.whitepaperEn}
                </a>
              )}
            </div>
          </div>

          {reader && (
            <div className="au-wp-reader">
              <iframe className="au-wp-frame" src={`${file}#view=FitH`} title={t.whitepaperReaderTitle} />
              <div className="au-row au-tight au-wp-readerlinks">
                <a className="au-chip" href={whitepaperFile('it')} target="_blank" rel="noreferrer">{t.whitepaperIt} ↗</a>
                {WHITEPAPER.available.includes('en') && (
                  <a className="au-chip" href={whitepaperFile('en')} target="_blank" rel="noreferrer">{t.whitepaperEn} ↗</a>
                )}
              </div>
            </div>
          )}

          <div className="au-wp-grid">
            <article className="au-wp-copy">
              <h3>{t.whitepaperHorizonTitle}</h3>
              <p>{t.whitepaperHorizon}</p>
            </article>
            <article className="au-wp-copy">
              <h3>{t.whitepaperDifficultiesTitle}</h3>
              <ul className="au-wp-diffs">
                {difficulties.map(([title, body]) => (
                  <li key={title}><b>{title}</b><span>{body}</span></li>
                ))}
              </ul>
            </article>
            <article className="au-wp-copy">
              <h3>{t.whitepaperDoesTitle}</h3>
              <div className="au-wp-does">
                <ul>{does.map((item) => <li key={item}>{item}</li>)}</ul>
                <ul className="au-wp-doesnot">{doesNot.map((item) => <li key={item}>{item}</li>)}</ul>
              </div>
            </article>
            <article className="au-wp-copy au-wp-pilot">
              <h3>{t.whitepaperPilotTitle}</h3>
              <p>{t.whitepaperPilot}</p>
            </article>
          </div>
        </div>
      )}
    </section>
  )
}
