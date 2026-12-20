/** Simplified pluriannual reading of festivals, cultural activities and
 *  instant actions (public/private). Placed next to the map for the Napoli fork. */

import type { CalendarSnapshot, EventInstance } from '../core/calendar/types.js'
import type { Strings, UiLang } from './i18n'

interface Props {
  ui: UiLang
  t: Strings
  calendar: CalendarSnapshot | null
  year: number
  selectedEventId?: string
  isCurator: boolean
  onYear: (year: number) => void
  onSelectEvent: (eventId: string | undefined) => void
}

function statusText(t: Strings, status: string): string {
  if (status === 'confirmed') return t.statusConfirmed
  if (status === 'cancelled') return t.statusCancelled
  if (status === 'tbd') return t.statusTbd
  return t.statusExpected
}

export default function AgendaPanel({ ui, t, calendar, year, selectedEventId, isCurator, onYear, onSelectEvent }: Props) {
  const currentYear = new Date().getFullYear()
  const years = Array.from(new Set([currentYear, currentYear + 1, currentYear + 2, currentYear + 3, year])).sort((a, b) => a - b)
  const instances = calendar?.instances ?? []
  const festivals = instances.filter((instance) => instance.kind !== 'action')
  const actions = instances.filter((instance) => instance.kind === 'action')
  const templateOf = (instance: EventInstance) => calendar?.templates.find((template) => template.id === instance.templateId)

  const kindLabel = (instance: EventInstance) => {
    if (instance.kind === 'festival') return t.agendaKindFestival
    if (instance.kind === 'action') return t.agendaKindAction
    return t.agendaKindCultural
  }

  const renderCard = (instance: EventInstance) => {
    const template = templateOf(instance)
    const isPrivate = instance.visibility === 'private'
    const hidden = isPrivate && !isCurator
    const selected = selectedEventId === instance.templateId
    const name = ui === 'en' ? instance.nameEn ?? instance.name : instance.name
    const note = ui === 'en' ? instance.notesEn ?? instance.notes : instance.notes
    const span = template?.years && template.years.length > 1
      ? `${Math.min(...template.years)}–${Math.max(...template.years)}`
      : `${year}`
    const window = instance.from ? `${instance.from} → ${instance.to || instance.from}` : instance.rule
    return (
      <article
        key={`${instance.templateId}-${year}`}
        className={`au-agenda-item${selected ? ' on' : ''}${isPrivate ? ' is-private' : ''}`}
        data-testid={`agenda-${isPrivate ? 'action' : 'event'}-${instance.templateId}`}
      >
        <div className="au-agenda-item-head">
          <span className={`au-agenda-kind kind-${instance.kind ?? 'cultural'}`}>{kindLabel(instance)}</span>
          {isPrivate && <span className="au-agenda-privacy private">{t.agendaPrivate}</span>}
          {!isPrivate && instance.kind === 'action' && <span className="au-agenda-privacy public">{t.agendaPublic}</span>}
          <span className="au-agenda-span">{span}</span>
        </div>
        {hidden ? (
          <p className="au-agenda-hidden">{t.agendaPrivateNote}</p>
        ) : (
          <>
            <h4>{name}</h4>
            <p className="au-agenda-window">{window} · {statusText(t, instance.status)}</p>
            {note && <p className="au-agenda-note">{note}</p>}
            <div className="au-agenda-actions">
              <button
                type="button"
                className={`au-chip${selected ? ' on' : ''}`}
                onClick={() => onSelectEvent(selected ? undefined : instance.templateId)}
              >
                {selected ? `${t.agendaClear} ×` : t.agendaSelect}
              </button>
              <a className="au-agenda-source" href={instance.source.url} target="_blank" rel="noreferrer">
                {t.agendaSource} ↗
              </a>
            </div>
          </>
        )}
      </article>
    )
  }

  return (
    <section className="au-agenda" data-testid="cultural-agenda">
      <div className="au-agenda-head">
        <h3>{t.agendaTitle}</h3>
        <span className="au-media-label">{t.agendaHint}</span>
      </div>

      <div className="au-agenda-years" role="group" aria-label={t.agendaPluriannual}>
        <span className="au-media-label">{t.agendaPluriannual}</span>
        {years.map((candidate) => (
          <button
            key={candidate}
            type="button"
            className={`au-chip${candidate === year ? ' on' : ''}`}
            aria-pressed={candidate === year}
            data-testid={`agenda-year-${candidate}`}
            onClick={() => onYear(candidate)}
          >
            {candidate}
          </button>
        ))}
      </div>

      <div className="au-agenda-group">
        <div className="au-agenda-group-head">
          <span className="au-media-label">{t.agendaFestivals}</span>
          <small>{t.agendaYear} {year} · {festivals.length}</small>
        </div>
        {festivals.length === 0
          ? <p className="au-hint au-agenda-empty">{t.agendaNoEvents}</p>
          : <div className="au-agenda-list">{festivals.map(renderCard)}</div>}
      </div>

      <div className="au-agenda-group">
        <div className="au-agenda-group-head">
          <span className="au-media-label">{t.agendaActions}</span>
          <small>{t.agendaYear} {year} · {actions.length}</small>
        </div>
        {actions.length === 0
          ? <p className="au-hint au-agenda-empty">{t.agendaNoEvents}</p>
          : <div className="au-agenda-list">{actions.map(renderCard)}</div>}
      </div>
    </section>
  )
}
