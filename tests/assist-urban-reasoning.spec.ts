import { describe, expect, it, vi } from 'vitest'
import { buildReasoningContext, fetchLlmStatus, localReasoning, MAX_REASONING_NODES, requestReasoning } from '../src/assist-urban/reasoning'
import type { StateBundle } from '../src/assist-urban/state-client'
import type { PublishedStory } from '../src/assist-urban/story'

function story(id: string, ts: string, text = 'Testo sanificato'): PublishedStory {
  return {
    id,
    ts,
    lang: 'it',
    dz: 'beirut',
    text,
    media: [{ id: 'm'.repeat(18), kind: 'image', size: 4 }],
    geo: { index: 'gr_r8_33.89_35.50', res: 8 },
    comparative: false,
    author_pseudonym: 'anon_x',
    scrubbed_terms: 0,
  } as PublishedStory
}

const ZONE = { id: 'beirut', label: 'Beirut', city: 'Beirut', focus: { it: 'focus it', en: 'focus en' } }

describe('reasoning context builder', () => {
  it('builds a bounded, coordinate-free context with categories and fabric edges', () => {
    const stories = [
      { ...story('st_old', '2026-12-01T00:00:00Z', 'a'.repeat(400)), area: 'Gemmayzeh', themes: ['varco_aperto_chiuso_informale'] },
      { ...story('st_new', '2026-12-02T00:00:00Z', 'Versione nuova'), area: 'Manara', themes: ['documented'] },
    ]
    const suggestedThemes = [
      { id: 'varco_aperto_chiuso_informale', it: 'varco aperto, chiuso, informale', en: 'open, closed, informal passage' },
      { id: 'documented', it: 'Fatto documentato', en: 'Documented fact' },
    ]
    const bundle = {
      state: {
        fabric: {
          nodes: [
            { storyId: 'st_old', weight: 0.3 },
            { storyId: 'st_new', weight: 0.9 },
          ],
          edges: [
            { id: 'e1', from: 'st_new', to: 'st_old', type: 'topic', weight: 0.8, explanation: 'same topic', band: 'foreground' },
          ],
        },
      },
    } as unknown as StateBundle
    const ctx = buildReasoningContext({
      task: 'interpret',
      lang: 'it',
      zone: ZONE,
      stories,
      bundle,
      suggestedThemes,
      question: '  Che cosa emerge?  ',
    })
    expect(ctx.nodes.map((node) => node.id)).toEqual(['st_new', 'st_old'])
    expect(ctx.nodes[1]!.excerpt.length).toBeLessThanOrEqual(260)
    expect(ctx.nodes[0]!.categories).toEqual(['Fatto documentato'])
    expect(ctx.nodes[1]!.categories).toEqual(['varco aperto, chiuso, informale'])
    expect(ctx.nodes[0]!.label).toBe('Manara')
    expect(ctx.edges).toEqual([{ from: 'st_new', to: 'st_old', type: 'topic', weight: 0.8, explanation: 'same topic' }])
    expect(ctx.stats).toMatchObject({ stories: 2, nodes: 2, edges: 1, geolocated: 2, withMedia: 2 })
    expect(ctx.question).toBe('Che cosa emerge?')
    const json = JSON.stringify(ctx)
    expect(json).not.toMatch(/"(?:lat|lon|latitude|longitude|author_pseudonym|editToken)"\s*:/)
    expect(json).not.toContain('author_pseudonym')
  })

  it('caps nodes and builds fallback place edges from shared anonymous cells', () => {
    const stories = Array.from({ length: MAX_REASONING_NODES + 5 }, (_, index) => story(`st_${String(index).padStart(4, '0')}`, `2026-12-${String((index % 28) + 1).padStart(2, '0')}T00:00:00Z`))
    const ctx = buildReasoningContext({ task: 'predict', lang: 'en', zone: ZONE, stories, suggestedThemes: [] })
    expect(ctx.nodes).toHaveLength(MAX_REASONING_NODES)
    expect(ctx.edges.length).toBeGreaterThan(0)
    expect(ctx.edges[0]).toMatchObject({ type: 'place' })
    expect(ctx.zone.focus).toBe('focus en')
  })
})

describe('reasoning client', () => {
  it('reads config status and forwards only the structured payload', async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === '/api/llm' && !init) {
        return new Response(JSON.stringify({ configured: true, model: 'qwen2.5:72b', provider: 'localhost:11434' }), { status: 200 })
      }
      return new Response(JSON.stringify({ text: 'Lettura assistiva', model: 'qwen2.5:72b' }), { status: 200 })
    })
    expect(await fetchLlmStatus(fetcher as unknown as typeof fetch)).toMatchObject({ configured: true, model: 'qwen2.5:72b' })
    const ctx = buildReasoningContext({ task: 'interpret', lang: 'it', zone: ZONE, stories: [story('st_a', 't')], suggestedThemes: [] })
    const result = await requestReasoning(ctx, fetcher as unknown as typeof fetch)
    expect(result).toEqual({ text: 'Lettura assistiva', model: 'qwen2.5:72b' })
    const [url, init] = fetcher.mock.calls[1]!
    expect(url).toBe('/api/llm')
    expect(init?.method).toBe('POST')
    expect(String(init?.body)).not.toMatch(/"lat"/)
  })

  it('surfaces configuration hints and rejects empty responses', async () => {
    const notConfigured = vi.fn(async () => new Response(JSON.stringify({ error: 'LLM not configured', hint: 'Set LLM_BASE_URL' }), { status: 503 }))
    await expect(requestReasoning({} as never, notConfigured as unknown as typeof fetch)).rejects.toThrow(/Set LLM_BASE_URL/)
    const empty = vi.fn(async () => new Response(JSON.stringify({ text: '   ' }), { status: 200 }))
    await expect(requestReasoning({} as never, empty as unknown as typeof fetch)).rejects.toThrow(/empty LLM response/)
  })
})

describe('local reasoning fallback and visitor API config', () => {
  it('produces a deterministic local reading with themes, edges and explicit limits', () => {
    const stories = [
      { ...story('st_a', '2026-12-01T00:00:00Z', 'Prima versione'), area: 'Gemmayzeh', themes: ['varco_aperto_chiuso_informale'] },
      { ...story('st_b', '2026-12-02T00:00:00Z', 'Seconda versione'), area: 'Gemmayzeh', themes: ['varco_aperto_chiuso_informale'] },
    ]
    const ctx = buildReasoningContext({
      task: 'predict',
      lang: 'it',
      zone: ZONE,
      stories,
      suggestedThemes: [{ id: 'varco_aperto_chiuso_informale', it: 'varco aperto, chiuso, informale', en: 'open, closed, informal passage' }],
      bundle: { state: { fabric: { nodes: [], edges: [{ id: 'e', from: 'st_a', to: 'st_b', type: 'topic', weight: 0.8, explanation: 'Temi in comune: varco', band: 'foreground' }] } } } as unknown as StateBundle,
    })
    const text = localReasoning(ctx)
    expect(text).toContain('Lettura del grafo')
    expect(text).toContain('varco aperto, chiuso, informale')
    expect(text).toContain('Gemmayzeh')
    expect(text).toContain('Ipotesi predittive condizionali')
    expect(text).toContain('Limiti')
    expect(text).not.toContain('gr_r8_')
    expect(localReasoning(ctx)).toBe(text)
  })

  it('sends visitor OpenAI-compatible config in the request when provided', async () => {
    const fetcher = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(JSON.stringify({ text: 'ok', model: 'my-model' }), { status: 200 }))
    const ctx = buildReasoningContext({ task: 'interpret', lang: 'en', zone: ZONE, stories: [], suggestedThemes: [] })
    await requestReasoning(ctx, fetcher as unknown as typeof fetch, { baseUrl: 'https://api.example.test/v1', model: 'my-model', apiKey: 'sk-test' })
    const body = JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body ?? '')) as { config?: { baseUrl: string; model: string; apiKey: string } }
    expect(body.config).toEqual({ baseUrl: 'https://api.example.test/v1', model: 'my-model', apiKey: 'sk-test' })
  })
})
