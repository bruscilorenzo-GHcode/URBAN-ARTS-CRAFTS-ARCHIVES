import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import handler from '../netlify/functions/llm'

const BASE_PAYLOAD = {
  task: 'interpret',
  lang: 'it',
  zone: { id: 'beirut', label: 'Beirut', city: 'Beirut', focus: 'varchi' },
  question: 'Che cosa emerge?',
  stats: { stories: 1, nodes: 1, edges: 0 },
  categories: [{ id: 'documented', label: 'Fatto documentato' }],
  nodes: [{
    id: 'st_abc123',
    cell: 'gr_r8_33.89_35.50',
    ts: '2026-12-18T00:00:00Z',
    lang: 'it',
    media: ['image'],
    excerpt: 'Testo sanificato',
    categories: ['Fatto documentato'],
    lat: 33.8932,
    lon: 35.5058,
    editToken: 'secret-token',
    extra: 'ignored',
  }],
  edges: [{ from: 'st_abc123', to: 'st_missing', type: 'place', weight: 0.4, explanation: 'x' }],
  secret: 'do-not-forward',
}

function post(body: unknown): Request {
  return new Request('https://example.test/api/llm', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

beforeEach(() => {
  vi.stubEnv('LLM_BASE_URL', '')
  vi.stubEnv('LLM_MODEL', '')
  vi.stubEnv('LLM_API_KEY', '')
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('LLM reasoning API', () => {
  it('reports configuration status without leaking keys or full URL', async () => {
    const off = await handler(new Request('https://example.test/api/llm'))
    expect(off.status).toBe(200)
    expect(await off.json()).toMatchObject({ configured: false, model: null })

    vi.stubEnv('LLM_BASE_URL', 'http://localhost:11434/v1')
    vi.stubEnv('LLM_MODEL', 'qwen2.5:72b')
    vi.stubEnv('LLM_API_KEY', 'super-secret')
    const on = await handler(new Request('https://example.test/api/llm'))
    const body = await on.json() as Record<string, unknown>
    expect(body).toMatchObject({ configured: true, model: 'qwen2.5:72b', provider: 'localhost:11434' })
    expect(JSON.stringify(body)).not.toContain('super-secret')
    expect(JSON.stringify(body)).not.toContain('http://localhost:11434/v1')
  })

  it('refuses to call when unconfigured and rejects bad requests', async () => {
    const notConfigured = await handler(post(BASE_PAYLOAD))
    expect(notConfigured.status).toBe(503)
    expect(await notConfigured.json()).toMatchObject({ code: 'llm_not_configured' })

    vi.stubEnv('LLM_BASE_URL', 'http://localhost:11434/v1')
    vi.stubEnv('LLM_MODEL', 'qwen2.5:72b')
    const method = await handler(new Request('https://example.test/api/llm', { method: 'DELETE' }))
    expect(method.status).toBe(405)
    const task = await handler(post({ ...BASE_PAYLOAD, task: 'generate-news' }))
    expect(task.status).toBe(400)
    const badJson = await handler(new Request('https://example.test/api/llm', { method: 'POST', body: '{' }))
    expect(badJson.status).toBe(400)
    const tooBig = await handler(post({ ...BASE_PAYLOAD, question: 'x'.repeat(130_000) }))
    expect(tooBig.status).toBe(413)
  })

  it('calls the OpenAI-compatible upstream with sanitized, coordinate-free context', async () => {
    vi.stubEnv('LLM_BASE_URL', 'http://localhost:11434/v1/')
    vi.stubEnv('LLM_MODEL', 'qwen2.5:72b')
    vi.stubEnv('LLM_API_KEY', 'local-key')
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      model: 'qwen2.5:72b',
      choices: [{ message: { content: '1) Lettura del grafo…' } }],
      usage: { total_tokens: 42 },
    }), { status: 200, headers: { 'content-type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)

    const response = await handler(post(BASE_PAYLOAD))
    expect(response.status).toBe(200)
    const body = await response.json() as { text: string; model: string; usage?: unknown }
    expect(body.text).toBe('1) Lettura del grafo…')
    expect(body.model).toBe('qwen2.5:72b')
    expect(body.usage).toEqual({ total_tokens: 42 })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('http://localhost:11434/v1/chat/completions')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer local-key')
    const upstreamBody = JSON.parse(String(init.body)) as { model: string; messages: Array<{ role: string; content: string }> }
    expect(upstreamBody.model).toBe('qwen2.5:72b')
    expect(upstreamBody.messages[0]!.content).toContain('Non decidi che cosa è vero')
    expect(upstreamBody.messages[0]!.content).toContain('INTERPRETATIVO')
    const user = upstreamBody.messages[1]!.content
    expect(user).toContain('Testo sanificato')
    expect(user).not.toContain('33.8932')
    expect(user).not.toContain('35.5058')
    expect(user).not.toContain('secret-token')
    expect(user).not.toContain('do-not-forward')
    expect(user).not.toContain('"lat"')
    expect(user).not.toContain('"lon"')
    expect(user).not.toContain('st_missing')
  })

  it('caps nodes and omits Authorization when no key is set', async () => {
    vi.stubEnv('LLM_BASE_URL', 'https://llm.example.test/v1')
    vi.stubEnv('LLM_MODEL', 'llama3.3:70b')
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    const nodes = Array.from({ length: 90 }, (_, index) => ({ id: `st_${String(index).padStart(4, '0')}`, excerpt: 'x' }))
    const response = await handler(post({ ...BASE_PAYLOAD, task: 'predict', nodes }))
    expect(response.status).toBe(200)
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined()
    const upstreamBody = JSON.parse(String(init.body)) as { messages: Array<{ content: string }> }
    expect(upstreamBody.messages[0]!.content).toContain('PREDITTIVO')
    const sent = JSON.parse(upstreamBody.messages[1]!.content) as { nodes: unknown[] }
    expect(sent.nodes).toHaveLength(60)
  })

  it('reports upstream failures and empty answers cleanly', async () => {
    vi.stubEnv('LLM_BASE_URL', 'https://llm.example.test/v1')
    vi.stubEnv('LLM_MODEL', 'llama3.3:70b')
    vi.stubGlobal('fetch', vi.fn(async () => new Response('quota exceeded', { status: 429 })))
    const upstreamError = await handler(post(BASE_PAYLOAD))
    expect(upstreamError.status).toBe(502)
    expect(await upstreamError.json()).toMatchObject({ error: 'LLM upstream error (429)' })

    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('ECONNREFUSED') }))
    const network = await handler(post(BASE_PAYLOAD))
    expect(network.status).toBe(502)
    expect(await network.json()).toMatchObject({ error: 'LLM upstream unreachable' })

    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: '  ' } }] }), { status: 200 })))
    const empty = await handler(post(BASE_PAYLOAD))
    expect(empty.status).toBe(502)
  })
})

describe('visitor-provided OpenAI-compatible API config', () => {
  it('uses the visitor baseUrl/model/key without server env', async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(JSON.stringify({ choices: [{ message: { content: 'Visitors answer' } }] }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    const response = await handler(post({
      ...BASE_PAYLOAD,
      config: { baseUrl: 'https://api.example.test/v1', model: 'visitor-model', apiKey: 'sk-visitor' },
    }))
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ text: 'Visitors answer', model: 'visitor-model' })
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://api.example.test/v1/chat/completions')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer sk-visitor')
    const upstream = JSON.parse(String(init.body)) as { model: string }
    expect(upstream.model).toBe('visitor-model')
  })

  it('validates visitor config and rejects unsafe URLs', async () => {
    const invalid = await handler(post({ ...BASE_PAYLOAD, config: { baseUrl: 'ftp://example.test', model: 'm' } }))
    expect(invalid.status).toBe(400)
    const incomplete = await handler(post({ ...BASE_PAYLOAD, config: { baseUrl: 'https://api.example.test/v1', model: '' } }))
    expect(incomplete.status).toBe(400)
  })
})
