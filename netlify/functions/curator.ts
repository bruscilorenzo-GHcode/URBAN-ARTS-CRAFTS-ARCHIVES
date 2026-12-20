// Curator password verification: unlocks pilot mode and story deletion.
// The shared password lives only in the server env CURATOR_TOKEN.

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

export default async function handler(request: Request): Promise<Response> {
  if (request.method !== 'POST') return json(405, { error: 'Method not allowed' })
  const text = await request.text()
  if (text.length > 2000) return json(413, { error: 'request too large' })
  let body: { password?: unknown }
  try {
    body = JSON.parse(text) as { password?: unknown }
  } catch {
    return json(400, { error: 'invalid JSON body' })
  }
  const password = typeof body.password === 'string' ? body.password.trim() : ''
  if (!password) return json(400, { error: 'password required' })
  const secret = env('CURATOR_TOKEN')?.trim() ?? ''
  if (secret.length < 4) return json(503, { error: 'curator password not configured' })
  if (password !== secret) return json(403, { error: 'invalid curator password' })
  return json(200, { ok: true })
}
