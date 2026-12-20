import { useCallback, useEffect, useMemo, useState } from 'react'
import type { DramaturgicalZone } from './pipeline/dramaturgical-zones'
import type { Strings, UiLang } from './i18n'
import type { PublishedStory } from './story.js'
import type { StateBundle } from './state-client'
import type { SuggestedTheme } from './story-themes'
import {
  buildReasoningContext,
  fetchLlmStatus,
  localReasoning,
  requestReasoning,
  type LlmStatus,
  type ReasoningTask,
} from './reasoning'

interface Props {
  t: Strings
  ui: UiLang
  zone: DramaturgicalZone
  stories: PublishedStory[]
  bundle: StateBundle | null
  suggestedThemes: SuggestedTheme[]
}

interface RunResult {
  task: ReasoningTask
  text: string
  model: string
  stats: { nodes: number; edges: number; stories: number }
}

const LLM_CONFIG_KEY = 'assist-urban.llm-config.v1'

interface StoredConfig {
  baseUrl: string
  model: string
  apiKey: string
}

function loadStoredConfig(): StoredConfig {
  if (typeof window === 'undefined') return { baseUrl: '', model: '', apiKey: '' }
  try {
    const raw = window.localStorage.getItem(LLM_CONFIG_KEY)
    if (!raw) return { baseUrl: '', model: '', apiKey: '' }
    const parsed = JSON.parse(raw) as Partial<StoredConfig>
    return {
      baseUrl: typeof parsed.baseUrl === 'string' ? parsed.baseUrl : '',
      model: typeof parsed.model === 'string' ? parsed.model : '',
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '',
    }
  } catch {
    return { baseUrl: '', model: '', apiKey: '' }
  }
}

export default function ReasoningPanel({ t, ui, zone, stories, bundle, suggestedThemes }: Props) {
  const [status, setStatus] = useState<LlmStatus | null>(null)
  const [statusError, setStatusError] = useState<string | null>(null)
  const [task, setTask] = useState<ReasoningTask>('interpret')
  const [question, setQuestion] = useState('')
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<RunResult | null>(null)
  const [baseUrl, setBaseUrl] = useState(() => loadStoredConfig().baseUrl)
  const [model, setModel] = useState(() => loadStoredConfig().model)
  const [apiKey, setApiKey] = useState(() => loadStoredConfig().apiKey)
  const [configNotice, setConfigNotice] = useState<string | null>(null)

  const loadStatus = useCallback(async () => {
    setStatusError(null)
    try {
      setStatus(await fetchLlmStatus())
    } catch (failure) {
      setStatusError(failure instanceof Error ? failure.message : 'unavailable')
    }
  }, [])

  useEffect(() => { void loadStatus() }, [loadStatus])

  const visitorConfig = useMemo(() => {
    const cleanBase = baseUrl.trim()
    const cleanModel = model.trim()
    if (!cleanBase || !cleanModel) return null
    return { baseUrl: cleanBase, model: cleanModel, ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}) }
  }, [apiKey, baseUrl, model])

  const preview = useMemo(() => buildReasoningContext({
    task,
    lang: ui,
    zone,
    stories,
    suggestedThemes,
    bundle,
    question,
  }), [bundle, question, stories, suggestedThemes, task, ui, zone])

  const saveVisitorConfig = () => {
    if (!visitorConfig) { setConfigNotice(t.reasoningApiIncomplete); return }
    try {
      window.localStorage.setItem(LLM_CONFIG_KEY, JSON.stringify(visitorConfig))
      setConfigNotice(t.reasoningApiSaved)
    } catch {
      setConfigNotice(t.reasoningApiIncomplete)
    }
  }

  const clearVisitorConfig = () => {
    try { window.localStorage.removeItem(LLM_CONFIG_KEY) } catch { /* ignore */ }
    setBaseUrl('')
    setModel('')
    setApiKey('')
    setConfigNotice(null)
  }

  const statusText = visitorConfig
    ? t.reasoningConfigured(visitorConfig.model, visitorConfig.baseUrl)
    : status?.configured
      ? t.reasoningConfigured(status.model ?? '', status.provider ?? '')
      : statusError
        ? `${t.reasoningError}: ${statusError}`
        : t.reasoningLocalFallback

  const run = useCallback(async () => {
    if (running) return
    setRunning(true)
    setError(null)
    try {
      const context = buildReasoningContext({
        task,
        lang: ui,
        zone,
        stories,
        suggestedThemes,
        bundle,
        question,
      })
      const stats = { nodes: context.stats.nodes, edges: context.stats.edges, stories: context.stats.stories }
      if (visitorConfig) {
        const answer = await requestReasoning(context, fetch, visitorConfig)
        setResult({ task, text: answer.text, model: answer.model ?? visitorConfig.model, stats })
      } else if (status?.configured) {
        const answer = await requestReasoning(context)
        setResult({ task, text: answer.text, model: answer.model ?? status.model ?? '', stats })
      } else {
        setResult({ task, text: localReasoning(context), model: t.reasoningLocalModel, stats })
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : t.reasoningError)
    } finally {
      setRunning(false)
    }
  }, [bundle, question, running, status, stories, suggestedThemes, t, task, ui, visitorConfig, zone])

  return (
    <div className="au-card" id="au-reasoning" data-testid="reasoning-panel">
      <div className="au-wall-head">
        <h2>{t.reasoningTitle}</h2>
        <button type="button" className="au-chip" onClick={() => void loadStatus()}>{t.reasoningRefresh}</button>
      </div>
      <p className="au-hint">{t.reasoningHint}</p>
      <p className="au-hint" data-testid="llm-status">{statusText}</p>

      <details className="au-llm-config" data-testid="llm-config">
        <summary>{t.reasoningYourApi}</summary>
        <div className="au-llm-config-grid">
          <label>
            <span className="au-media-label">{t.reasoningApiBaseUrl}</span>
            <input
              type="url"
              value={baseUrl}
              placeholder="https://api.openai.com/v1"
              data-testid="llm-base-url"
              onChange={(event) => { setBaseUrl(event.target.value); setConfigNotice(null) }}
            />
          </label>
          <label>
            <span className="au-media-label">{t.reasoningApiModel}</span>
            <input
              type="text"
              value={model}
              placeholder="qwen2.5:72b"
              data-testid="llm-model"
              onChange={(event) => { setModel(event.target.value); setConfigNotice(null) }}
            />
          </label>
          <label>
            <span className="au-media-label">{t.reasoningApiKey}</span>
            <input
              type="password"
              value={apiKey}
              autoComplete="off"
              data-testid="llm-api-key"
              onChange={(event) => { setApiKey(event.target.value); setConfigNotice(null) }}
            />
          </label>
        </div>
        <div className="au-row au-tight">
          <button type="button" className="au-chip" data-testid="llm-save-config" onClick={saveVisitorConfig}>{t.reasoningApiSave}</button>
          <button type="button" className="au-chip" data-testid="llm-clear-config" onClick={clearVisitorConfig}>{t.reasoningApiClear}</button>
        </div>
        {configNotice && <p className="au-hint" data-testid="llm-config-notice">{configNotice}</p>}
      </details>

      <div className="au-row au-tight">
        <button
          type="button"
          className={`au-chip${task === 'interpret' ? ' on' : ''}`}
          aria-pressed={task === 'interpret'}
          data-testid="llm-task-interpret"
          onClick={() => setTask('interpret')}
        >
          {t.reasoningTaskInterpret}
        </button>
        <button
          type="button"
          className={`au-chip${task === 'predict' ? ' on' : ''}`}
          aria-pressed={task === 'predict'}
          data-testid="llm-task-predict"
          onClick={() => setTask('predict')}
        >
          {t.reasoningTaskPredict}
        </button>
      </div>
      <label className="au-llm-question">
        <span className="au-media-label">{t.reasoningQuestion}</span>
        <input
          type="text"
          value={question}
          maxLength={600}
          placeholder={t.reasoningQuestionPh}
          data-testid="llm-question"
          onChange={(event) => setQuestion(event.target.value)}
        />
      </label>
      <div className="au-row au-tight">
        <button
          type="button"
          className="au-submit"
          data-testid="llm-run"
          disabled={running || stories.length === 0}
          onClick={() => void run()}
        >
          {running ? t.reasoningRunning : t.reasoningRun}
        </button>
        <span className="au-hint" data-testid="llm-graph-stats">
          {t.reasoningGraphStats(preview.stats.nodes, preview.stats.edges, preview.stats.stories)}
        </span>
      </div>
      {error && <p className="au-error" data-testid="llm-error">{error}</p>}
      {result && (
        <div className="au-llm-result" data-testid="llm-result">
          <div className="au-wall-head">
            <span className="au-media-label">
              {t.reasoningResult} · {result.task === 'predict' ? t.reasoningTaskPredict : t.reasoningTaskInterpret}
            </span>
            <span className="au-wall-id">
              {result.model} · {t.reasoningGraphStats(result.stats.nodes, result.stats.edges, result.stats.stories)}
            </span>
          </div>
          <p className="au-llm-text">{result.text}</p>
          <p className="au-hint">{t.reasoningDisclaimer}</p>
        </div>
      )}
    </div>
  )
}
