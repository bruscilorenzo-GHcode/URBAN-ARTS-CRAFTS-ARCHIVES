/** Optional open-source LLM reasoning layer (/api/llm).
 *
 *  OpenAI-compatible chat-completions proxy to any self-hosted or open-model
 *  endpoint (vLLM, Ollama, TGI, …). Server-side env:
 *    LLM_BASE_URL  e.g. http://localhost:11434/v1 or https://host/v1
 *    LLM_MODEL     e.g. llama3.3:70b, qwen2.5:72b-instruct
 *    LLM_API_KEY   optional (omit for local Ollama)
 *
 *  The request carries only allow-listed, already-scrubbed story excerpts,
 *  anonymous grid cells and typed fabric edges. Coordinates, media, author
 *  tokens and unknown fields are never forwarded. The model is advisory: it
 *  cannot decide what is true, label actors, or publish anything. */

const MAX_BODY_CHARS = 120_000
const MAX_NODES = 60
const MAX_EDGES = 120
const MAX_EXCERPT = 320
const MAX_QUESTION = 800
const MAX_CATEGORIES = 40
const MAX_OUTPUT = 12_000
const DEFAULT_TIMEOUT_MS = 60_000

const ALLOWED_TASKS = new Set(['interpret', 'predict'])
const ALLOWED_MEDIA = new Set(['image', 'video', 'audio', 'text'])

interface CleanNode {
  id: string
  cell: string | null
  ts: string | null
  lang: string | null
  media: string[]
  excerpt: string
  categories: string[]
}

interface CleanEdge {
  from: string
  to: string
  type: string
  weight: number
  explanation: string
}

interface CleanInput {
  task: 'interpret' | 'predict'
  lang: 'it' | 'en'
  zone: { id: string; label: string; city: string; focus: string }
  question: string
  stats: Record<string, number>
  categories: Array<{ id: string; label: string }>
  nodes: CleanNode[]
  edges: CleanEdge[]
}

function env(name: string): string | undefined {
  const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process
  return proc?.env?.[name]
}

function json(status: number, data: unknown): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  })
}

function textField(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

function safeId(value: unknown): string | null {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{3,64}$/.test(value) ? value : null
}

function safeCell(value: unknown): string | null {
  return typeof value === 'string' && /^gr_r[5-9]_-?\d+(?:\.\d+)?_-?\d+(?:\.\d+)?$/.test(value)
    ? value.slice(0, 48)
    : null
}

function chatUrl(base: string): string {
  const trimmed = base.trim().replace(/\/+$/, '')
  return trimmed.endsWith('/chat/completions') ? trimmed : `${trimmed}/chat/completions`
}

function normalizedConfig(): { url: string; model: string; apiKey: string } | null {
  const base = env('LLM_BASE_URL')?.trim()
  const model = env('LLM_MODEL')?.trim()
  if (!base || !model) return null
  try {
    const parsed = new URL(base)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
  } catch {
    return null
  }
  return { url: chatUrl(base), model, apiKey: env('LLM_API_KEY')?.trim() ?? '' }
}

function visitorConfig(raw: unknown): { url: string; model: string; apiKey: string } | { error: string } | null {
  if (raw === undefined || raw === null) return null
  if (typeof raw !== 'object') return { error: 'invalid config' }
  const record = raw as Record<string, unknown>
  const base = typeof record.baseUrl === 'string' ? record.baseUrl.trim().slice(0, 500) : ''
  const model = typeof record.model === 'string' ? record.model.trim().slice(0, 120) : ''
  const apiKey = typeof record.apiKey === 'string' ? record.apiKey.trim().slice(0, 500) : ''
  if (!base || !model) return { error: 'config requires baseUrl and model' }
  try {
    const parsed = new URL(base)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return { error: 'config baseUrl must be http(s)' }
  } catch {
    return { error: 'config baseUrl is invalid' }
  }
  return { url: chatUrl(base), model, apiKey }
}

function cleanInput(raw: unknown): CleanInput | { error: string } {
  if (!raw || typeof raw !== 'object') return { error: 'invalid JSON body' }
  const body = raw as Record<string, unknown>
  const task = typeof body.task === 'string' && ALLOWED_TASKS.has(body.task) ? body.task as 'interpret' | 'predict' : null
  if (!task) return { error: 'task must be interpret or predict' }
  const lang = body.lang === 'en' ? 'en' : 'it'
  const zoneRaw = body.zone && typeof body.zone === 'object' ? body.zone as Record<string, unknown> : {}
  const zone = {
    id: textField(zoneRaw.id, 64) || 'dz',
    label: textField(zoneRaw.label, 80),
    city: textField(zoneRaw.city, 80),
    focus: textField(zoneRaw.focus, 240),
  }
  const question = textField(body.question, MAX_QUESTION)
  const statsRaw = body.stats && typeof body.stats === 'object' ? body.stats as Record<string, unknown> : {}
  const stats: Record<string, number> = {}
  for (const key of ['stories', 'nodes', 'edges', 'geolocated', 'withMedia', 'categories']) {
    const value = Number(statsRaw[key])
    if (Number.isFinite(value)) stats[key] = Math.max(0, Math.floor(value))
  }
  const categories = Array.isArray(body.categories)
    ? body.categories.slice(0, MAX_CATEGORIES).map((item) => {
      const record = item && typeof item === 'object' ? item as Record<string, unknown> : {}
      return { id: textField(record.id, 48), label: textField(record.label, 60) }
    }).filter((item) => item.id && item.label)
    : []
  const nodes: CleanNode[] = Array.isArray(body.nodes)
    ? body.nodes.slice(0, MAX_NODES).map((item) => {
      const record = item && typeof item === 'object' ? item as Record<string, unknown> : {}
      const id = safeId(record.id)
      if (!id) return null
      const media = Array.isArray(record.media)
        ? record.media.filter((kind): kind is string => typeof kind === 'string' && ALLOWED_MEDIA.has(kind)).slice(0, 6)
        : []
      const nodeCategories = Array.isArray(record.categories)
        ? record.categories.filter((value): value is string => typeof value === 'string').map((value) => value.slice(0, 60)).slice(0, 12)
        : []
      return {
        id,
        cell: safeCell(record.cell),
        ts: typeof record.ts === 'string' ? record.ts.slice(0, 32) : null,
        lang: typeof record.lang === 'string' ? record.lang.slice(0, 8) : null,
        media,
        excerpt: textField(record.excerpt, MAX_EXCERPT),
        categories: nodeCategories,
      }
    }).filter((node): node is CleanNode => !!node)
    : []
  const ids = new Set(nodes.map((node) => node.id))
  const edges: CleanEdge[] = Array.isArray(body.edges)
    ? body.edges.slice(0, MAX_EDGES).map((item) => {
      const record = item && typeof item === 'object' ? item as Record<string, unknown> : {}
      const from = safeId(record.from)
      const to = safeId(record.to)
      if (!from || !to || !ids.has(from) || !ids.has(to)) return null
      const weight = Number(record.weight)
      return {
        from,
        to,
        type: textField(record.type, 32) || 'relation',
        weight: Number.isFinite(weight) ? Math.max(0, Math.min(1, weight)) : 0,
        explanation: textField(record.explanation, 200),
      }
    }).filter((edge): edge is CleanEdge => !!edge)
    : []
  return { task, lang, zone, question, stats, categories, nodes, edges }
}

const SYSTEM_IT = `Sei un analista drammaturgico assistivo. Lavori SOLO sul corpus strutturato fornito (versioni ancorate a fatto, luogo, tempo e autore; celle geografiche anonime; archi tipizzati) e non inventi fatti, fonti o coordinate.
Regole vincolanti:
- Non decidi che cosa è vero e non dichiari quale versione sia la verità; rendi ispezionabile il ragionamento.
- Non etichetti attori, testate o comunità come manipolatori.
- Distingui sempre ciò che è osservato nel corpus da ciò che è ipotesi interpretativa o previsione condizionale.
- Cita i nodi con il loro id (es. st_…) o la cella anonima; non inventare id.
- Non localizzare persone né ricostruire traiettorie: ragiona per celle aggregate.
- Se i dati sono scarsi o il grafo è incompleto, dichiaralo tra i limiti.
Formato della risposta: 1) Lettura del grafo; 2) Relazioni, contraddizioni, riusi e silenzi; 3) Ipotesi interpretative (o scenari predittivi condizionali, se il task è predict); 4) Che cosa verificare o chiedere; 5) Limiti. Rispondi in italiano, in modo conciso e operativo.`

const SYSTEM_EN = `You are an assistive dramaturgical analyst. You work ONLY on the structured corpus provided (versions anchored to a fact, place, time and author; anonymous geographic cells; typed edges) and you do not invent facts, sources or coordinates.
Binding rules:
- You do not decide what is true and do not declare which version is true; you make the reasoning inspectable.
- You do not label actors, outlets or communities as manipulators.
- Always separate what is observed in the corpus from interpretive hypotheses or conditional predictions.
- Cite nodes by their id (e.g. st_…) or anonymous cell; never invent ids.
- Do not locate people or reconstruct trajectories: reason by aggregated cells.
- If data is sparse or the graph incomplete, say so under limits.
Response format: 1) Reading of the graph; 2) Relations, contradictions, reuses and silences; 3) Interpretive hypotheses (or conditional predictive scenarios when task is predict); 4) What to verify or ask next; 5) Limits. Answer in English, concisely and operationally.`

function systemPrompt(input: CleanInput): string {
  const base = input.lang === 'en' ? SYSTEM_EN : SYSTEM_IT
  const taskLine = input.task === 'predict'
    ? (input.lang === 'en'
      ? 'Task: PREDICTIVE. Produce conditional, clearly hypothetical trajectories and signals to watch; never present them as forecasts or truth.'
      : 'Task: PREDITTIVO. Produci traiettorie condizionali e chiaramente ipotetiche e segnali da osservare; non presentarli mai come previsioni o verità.')
    : (input.lang === 'en'
      ? 'Task: INTERPRETIVE. Read the dramaturgical graph: dominant relations, contradictions, reuses, attribution shifts and silences.'
      : 'Task: INTERPRETATIVO. Leggi il grafo drammaturgico: relazioni dominanti, contraddizioni, riusi, slittamenti di attribuzione e silenzi.')
  return `${base}\n\n${taskLine}`
}

function userPrompt(input: CleanInput): string {
  const payload = {
    zone: input.zone,
    stats: input.stats,
    categories: input.categories,
    nodes: input.nodes,
    edges: input.edges,
    ...(input.question ? { question: input.question } : {}),
  }
  return JSON.stringify(payload)
}

function extractContent(body: unknown): string {
  if (!body || typeof body !== 'object') return ''
  const choices = (body as { choices?: unknown }).choices
  if (!Array.isArray(choices) || choices.length === 0) return ''
  const message = (choices[0] as { message?: { content?: unknown } }).message
  const content = message?.content
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    return content.map((part) => {
      if (typeof part === 'string') return part
      if (part && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string') return (part as { text: string }).text
      return ''
    }).join('')
  }
  return ''
}

async function handlePost(request: Request): Promise<Response> {
  const rawText = await request.text()
  if (rawText.length > MAX_BODY_CHARS) return json(413, { error: 'request too large' })
  let raw: unknown
  try {
    raw = JSON.parse(rawText)
  } catch {
    return json(400, { error: 'invalid JSON body' })
  }
  const rawRecord = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {}
  const visitor = visitorConfig(rawRecord.config)
  if (visitor && 'error' in visitor) return json(400, { error: visitor.error })
  const config = visitor ?? normalizedConfig()
  if (!config) {
    return json(503, {
      error: 'LLM not configured',
      code: 'llm_not_configured',
      hint: 'Set LLM_BASE_URL and LLM_MODEL on the server, or provide your own OpenAI-compatible API config (baseUrl, model, optional apiKey) with the request.',
    })
  }
  const clean = cleanInput(raw)
  if ('error' in clean) return json(400, { error: clean.error })
  const timeoutRaw = Number(env('LLM_TIMEOUT_MS'))
  const timeoutMs = Number.isFinite(timeoutRaw) && timeoutRaw >= 5_000 && timeoutRaw <= 120_000 ? timeoutRaw : DEFAULT_TIMEOUT_MS
  let upstream: Response
  try {
    const signal = typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal
      ? AbortSignal.timeout(timeoutMs)
      : undefined
    upstream = await fetch(config.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {}),
      },
      body: JSON.stringify({
        model: config.model,
        messages: [
          { role: 'system', content: systemPrompt(clean) },
          { role: 'user', content: userPrompt(clean) },
        ],
        temperature: 0.2,
        max_tokens: 900,
        stream: false,
      }),
      ...(signal ? { signal } : {}),
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'upstream request failed'
    return json(502, { error: 'LLM upstream unreachable', detail: message.slice(0, 200) })
  }
  if (!upstream.ok) {
    const detail = await upstream.text().catch(() => '')
    return json(502, {
      error: `LLM upstream error (${upstream.status})`,
      detail: detail.slice(0, 300),
    })
  }
  let body: unknown
  try {
    body = await upstream.json()
  } catch {
    return json(502, { error: 'LLM upstream returned invalid JSON' })
  }
  const text = extractContent(body).trim().slice(0, MAX_OUTPUT)
  if (!text) return json(502, { error: 'LLM upstream returned an empty response' })
  const model = typeof (body as { model?: unknown }).model === 'string'
    ? (body as { model: string }).model
    : config.model
  const usage = (body as { usage?: unknown }).usage
  return json(200, { text, model, ...(usage && typeof usage === 'object' ? { usage } : {}) })
}

export default async function handler(request: Request): Promise<Response> {
  if (request.method === 'GET') {
    const config = normalizedConfig()
    if (!config) {
      return json(200, {
        configured: false,
        model: null,
        provider: null,
        hint: 'Set LLM_BASE_URL and LLM_MODEL (open-source OpenAI-compatible endpoint, e.g. vLLM or Ollama); LLM_API_KEY is optional for local models.',
      })
    }
    let provider = ''
    try { provider = new URL(config.url).host } catch { provider = '' }
    return json(200, { configured: true, model: config.model, provider })
  }
  if (request.method === 'POST') return handlePost(request)
  return json(405, { error: 'Method not allowed' })
}
