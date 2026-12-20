import type { VercelRequest, VercelResponse } from '@vercel/node'
import story from '../netlify/functions/story'
import zones from '../netlify/functions/zones'
import cities from '../netlify/functions/cities'
import curator from '../netlify/functions/curator'
import packs from '../netlify/functions/packs'
import state from '../netlify/functions/state'
import telemetry from '../netlify/functions/telemetry'
import media from '../netlify/functions/media'
import mediaUpload from '../netlify/functions/media-upload'
import geocode from '../netlify/functions/geocode'
import llm from '../netlify/functions/llm'

type WebHandler = (request: Request, context: unknown) => Promise<Response>

const ROUTES: Record<string, WebHandler> = {
  'story': story as WebHandler,
  'zones': zones as WebHandler,
  'cities': cities as WebHandler,
  'curator': curator as WebHandler,
  'packs': packs as WebHandler,
  'state': state as WebHandler,
  'telemetry': telemetry as WebHandler,
  'media': media as WebHandler,
  'media-upload': mediaUpload as WebHandler,
  'geocode': geocode as WebHandler,
  'llm': llm as WebHandler,
}

async function readBody(req: VercelRequest): Promise<Uint8Array | undefined> {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return undefined
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
  if (chunks.length === 0) return undefined
  return new Uint8Array(Buffer.concat(chunks))
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  const rawUrl = req.url || '/api'
  const route = rawUrl.split('?')[0]!.replace(/^\/api\//, '').replace(/\/+$/, '')
  const page = ROUTES[route]
  if (!page) {
    res.status(404).json({ error: 'not found' })
    return
  }
  try {
    const headers = new Headers()
    for (const [key, value] of Object.entries(req.headers)) {
      if (Array.isArray(value)) headers.set(key, value.join(', '))
      else if (typeof value === 'string') headers.set(key, value)
    }
    const body = await readBody(req)
    const url = `https://${req.headers.host || 'localhost'}${rawUrl}`
    const request = new Request(url, {
      method: req.method || 'GET',
      headers,
      ...(body ? { body: body as BodyInit } : {}),
    })
    const response = await page(request, {})
    res.status(response.status)
    response.headers.forEach((value, key) => {
      if (key.toLowerCase() === 'set-cookie') return
      res.setHeader(key, value)
    })
    const payload = new Uint8Array(await response.arrayBuffer())
    res.send(Buffer.from(payload))
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'server error' })
  }
}
