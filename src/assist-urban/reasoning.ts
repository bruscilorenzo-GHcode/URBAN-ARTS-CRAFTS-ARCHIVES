/** Client helpers for the optional open-source LLM reasoning layer.
 *
 *  Only already-published, scrubbed text and anonymous grid cells are sent,
 *  only when the journalist asks for it. No media, no exact coordinates, no
 *  author tokens. The LLM is advisory: it never edits records or publishes. */

import type { StateBundle } from './state-client'
import type { PublishedStory } from './story'
import { themeLabel, type SuggestedTheme } from './story-themes'
import type { UiLang } from './i18n'

export type ReasoningTask = 'interpret' | 'predict'

export interface ReasoningNode {
  id: string
  label: string
  cell: string | null
  ts: string | null
  lang: string | null
  media: string[]
  excerpt: string
  categories: string[]
}

export interface VisitorLlmConfig {
  baseUrl: string
  model: string
  apiKey?: string
}

export interface ReasoningEdge {
  from: string
  to: string
  type: string
  weight: number
  explanation: string
}

export interface ReasoningContext {
  task: ReasoningTask
  lang: UiLang
  zone: { id: string; label: string; city: string; focus: string }
  question?: string
  stats: { stories: number; nodes: number; edges: number; geolocated: number; withMedia: number; categories: number }
  categories: Array<{ id: string; label: string }>
  nodes: ReasoningNode[]
  edges: ReasoningEdge[]
}

export interface ReasoningResult {
  text: string
  model?: string
}

export const MAX_REASONING_NODES = 60
export const MAX_REASONING_EDGES = 120
export const REASONING_EXCERPT_CHARS = 260

export function buildReasoningContext(input: {
  task: ReasoningTask
  lang: UiLang
  zone: { id: string; label: string; city: string; focus: { it: string; en: string } }
  stories: PublishedStory[]
  suggestedThemes: SuggestedTheme[]
  bundle?: StateBundle | null
  question?: string
}): ReasoningContext {
  const { task, lang, zone, stories, suggestedThemes, bundle } = input
  const categoryLabels = new Map(suggestedThemes.map((theme) => [theme.id, lang === 'en' ? theme.en : theme.it]))
  const customValues = new Set<string>()
  for (const story of stories) {
    for (const value of story.themes ?? []) {
      if (!categoryLabels.has(value)) categoryLabels.set(value, themeLabel(value, lang, suggestedThemes))
      customValues.add(value)
    }
  }
  const categories = [
    ...suggestedThemes.map((theme) => ({ id: theme.id, label: lang === 'en' ? theme.en : theme.it })),
    ...[...customValues].filter((value) => !suggestedThemes.some((theme) => theme.id === value)).map((value) => ({ id: value, label: categoryLabels.get(value) ?? value })),
  ].slice(0, 40)
  const fabricNodes = new Map((bundle?.state.fabric.nodes ?? []).map((node) => [node.storyId, node]))
  const ranked = stories.slice().sort((a, b) => {
    const wa = fabricNodes.get(a.id)?.weight ?? 1
    const wb = fabricNodes.get(b.id)?.weight ?? 1
    if (wb !== wa) return wb - wa
    return b.ts.localeCompare(a.ts)
  })
  const chosen = ranked.slice(0, MAX_REASONING_NODES)
  const ids = new Set(chosen.map((story) => story.id))
  const nodes: ReasoningNode[] = chosen.map((story) => {
    const firstLine = story.text.split('\n')[0]?.trim() ?? ''
    const fallbackLabel = story.area?.trim() || firstLine.slice(0, 48) || story.id.slice(0, 12)
    return {
      id: story.id,
      label: fallbackLabel.slice(0, 60),
      cell: story.geo?.index ?? null,
      ts: typeof story.ts === 'string' ? story.ts.slice(0, 32) : null,
      lang: typeof story.lang === 'string' ? story.lang.slice(0, 8) : null,
      media: story.media.map((media) => media.kind).slice(0, 6),
      excerpt: story.text.slice(0, REASONING_EXCERPT_CHARS),
      categories: (story.themes ?? []).map((value) => categoryLabels.get(value) ?? themeLabel(value, lang, suggestedThemes)).slice(0, 12),
    }
  })

  let edges: ReasoningEdge[] = (bundle?.state.fabric.edges ?? [])
    .filter((edge) => ids.has(edge.from) && ids.has(edge.to))
    .slice()
    .sort((a, b) => b.weight - a.weight)
    .slice(0, MAX_REASONING_EDGES)
    .map((edge) => ({
      from: edge.from,
      to: edge.to,
      type: edge.type,
      weight: Math.round(edge.weight * 1000) / 1000,
      explanation: edge.explanation.slice(0, 200),
    }))

  if (edges.length === 0) {
    const byCell = new Map<string, string[]>()
    for (const node of nodes) {
      if (!node.cell) continue
      const list = byCell.get(node.cell) ?? []
      list.push(node.id)
      byCell.set(node.cell, list)
    }
    outer: for (const [cell, list] of byCell) {
      for (let index = 1; index < list.length && edges.length < MAX_REASONING_EDGES; index += 1) {
        edges.push({
          from: list[index - 1]!,
          to: list[index]!,
          type: 'place',
          weight: 0.4,
          explanation: `same anonymous grid cell ${cell}`,
        })
        if (edges.length >= MAX_REASONING_EDGES) break outer
      }
    }
  }

  const question = input.question?.trim().slice(0, 600)
  return {
    task,
    lang,
    zone: {
      id: zone.id,
      label: zone.label.slice(0, 80),
      city: zone.city.slice(0, 80),
      focus: (lang === 'en' ? zone.focus.en : zone.focus.it).slice(0, 240),
    },
    ...(question ? { question } : {}),
    stats: {
      stories: stories.length,
      nodes: nodes.length,
      edges: edges.length,
      geolocated: stories.filter((story) => !!story.geo).length,
      withMedia: stories.filter((story) => story.media.length > 0).length,
      categories: categories.length,
    },
    categories,
    nodes,
    edges,
  }
}

export interface LlmStatus {
  configured: boolean
  model?: string | null
  provider?: string | null
  hint?: string
}

export async function fetchLlmStatus(fetcher: typeof fetch = fetch): Promise<LlmStatus> {
  const response = await fetcher('/api/llm')
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return await response.json() as LlmStatus
}

export async function requestReasoning(
  payload: ReasoningContext,
  fetcher: typeof fetch = fetch,
  visitorConfig?: VisitorLlmConfig | null,
): Promise<ReasoningResult> {
  const requestBody = visitorConfig && visitorConfig.baseUrl.trim() && visitorConfig.model.trim()
    ? { ...payload, config: { baseUrl: visitorConfig.baseUrl.trim(), model: visitorConfig.model.trim(), ...(visitorConfig.apiKey?.trim() ? { apiKey: visitorConfig.apiKey.trim() } : {}) } }
    : payload
  const response = await fetcher('/api/llm', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(requestBody),
  })
  const body = await response.json().catch(() => ({})) as { text?: string; model?: string; error?: string; hint?: string }
  if (!response.ok) {
    throw new Error(body.hint || body.error || `HTTP ${response.status}`)
  }
  if (typeof body.text !== 'string' || !body.text.trim()) throw new Error('empty LLM response')
  return { text: body.text.trim(), ...(body.model ? { model: body.model } : {}) }
}


/** Deterministic local fallback when no LLM API is configured or chosen.
 *  Reads only the structured corpus (nodes, labels, themes, typed edges) and
 *  writes an honest structural reading: no invented facts, no truth verdict. */
export function localReasoning(context: ReasoningContext): string {
  const en = context.lang === 'en'
  const nodeById = new Map(context.nodes.map((node) => [node.id, node]))
  const degree = new Map<string, number>()
  const byType = new Map<string, number>()
  for (const edge of context.edges) {
    byType.set(edge.type, (byType.get(edge.type) ?? 0) + 1)
    degree.set(edge.from, (degree.get(edge.from) ?? 0) + 1)
    degree.set(edge.to, (degree.get(edge.to) ?? 0) + 1)
  }
  const rankedNodes = context.nodes.slice().sort((a, b) => (degree.get(b.id) ?? 0) - (degree.get(a.id) ?? 0))
  const topNodes = rankedNodes.slice(0, 4)
  const themes = new Map<string, number>()
  for (const node of context.nodes) {
    for (const theme of node.categories) themes.set(theme, (themes.get(theme) ?? 0) + 1)
  }
  const rankedThemes = [...themes.entries()].sort((a, b) => b[1] - a[1])
  const untagged = context.nodes.filter((node) => node.categories.length === 0)
  const ungeolocated = context.nodes.filter((node) => !node.cell)
  const edgeSummary = [...byType.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([type, count]) => `${type}: ${count}`)
    .join(' · ') || (en ? 'no edges in the current graph' : 'nessun arco nel grafo corrente')
  const themeSummary = rankedThemes
    .slice(0, 5)
    .map(([label, count]) => `${label} (${count})`)
    .join(' · ') || (en ? 'no authored themes yet' : 'nessun tema inserito dal raccontatore')
  const topEdgeLines = context.edges
    .slice()
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 4)
    .map((edge) => {
      const from = nodeById.get(edge.from)?.label ?? edge.from
      const to = nodeById.get(edge.to)?.label ?? edge.to
      return `- ${from} ↔ ${to} — ${edge.type} (${edge.weight.toFixed(2)}): ${edge.explanation}`
    })

  if (en) {
    const lines = [
      `1) Reading of the graph: ${context.stats.stories} versions in ${context.zone.label}, ${context.stats.nodes} nodes and ${context.stats.edges} edges considered (${edgeSummary}).`,
      `2) Relations, themes and silences: dominant authored themes: ${themeSummary}. ${untagged.length ? `${untagged.length} versions have no theme assigned yet.` : 'Every version carries at least one theme.'} ${ungeolocated.length ? `${ungeolocated.length} versions have no anonymous cell.` : ''}`.trim(),
      ...(topEdgeLines.length ? ['Strongest relations:', ...topEdgeLines] : []),
      topNodes.length
        ? `3) Interpretive ${context.task === 'predict' ? 'and conditional predictive ' : ''}hypotheses (to be verified, not truth): the most connected places are ${topNodes.map((node) => `${node.label} (${degree.get(node.id) ?? 0})`).join(', ')}. ${context.task === 'predict' ? 'Watch whether the dominant themes keep attracting links across these places in the next updates.' : 'Read these hubs together with their shared themes before treating any version as isolated.'}`
        : '3) No nodes available for a reading.',
      `4) What to verify or ask next: check sources behind ${topNodes.slice(0, 2).map((node) => node.label).join(' and ') || 'the corpus'}; look for versions that reuse the same theme without new evidence; verify the silences where no theme or cell is present.`,
      `5) Limits: local deterministic reasoning over the provided corpus (no external LLM call, no embeddings, no media analysis, no exact coordinates). Editorial judgement remains human.`,
    ]
    return lines.join('\n\n')
  }
  const lines = [
    `1) Lettura del grafo: ${context.stats.stories} versioni in ${context.zone.label}, ${context.stats.nodes} nodi e ${context.stats.edges} archi considerati (${edgeSummary}).`,
    `2) Relazioni, temi e silenzi: temi dominanti del raccontatore: ${themeSummary}. ${untagged.length ? `${untagged.length} versioni non hanno ancora un tema assegnato.` : 'Ogni versione ha almeno un tema.'} ${ungeolocated.length ? `${ungeolocated.length} versioni non hanno una cella anonima.` : ''}`.trim(),
    ...(topEdgeLines.length ? ['Relazioni più forti:', ...topEdgeLines] : []),
    topNodes.length
      ? `3) Ipotesi ${context.task === 'predict' ? 'predittive condizionali e ' : ''}interpretative (da verificare, non verità): i luoghi più collegati sono ${topNodes.map((node) => `${node.label} (${degree.get(node.id) ?? 0})`).join(', ')}. ${context.task === 'predict' ? 'Osservare se nei prossimi aggiornamenti i temi dominanti continuano ad attirare legami tra questi luoghi.' : 'Leggere questi snodi insieme ai temi condivisi prima di trattare una versione come isolata.'}`
      : '3) Nessun nodo disponibile per una lettura.',
    `4) Che cosa verificare o chiedere: controllare le fonti dietro ${topNodes.slice(0, 2).map((node) => node.label).join(' e ') || 'il corpus'}; cercare versioni che riusano lo stesso tema senza nuova evidenza; verificare i silenzi dove mancano tema o cella.`,
    `5) Limiti: analisi locale deterministica sul solo corpus fornito (nessuna chiamata LLM esterna, nessun embedding, nessuna analisi dei media, nessuna coordinata esatta). La decisione editoriale resta umana.`,
  ]
  return lines.join('\n\n')
}
