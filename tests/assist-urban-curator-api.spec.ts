import { afterEach, describe, expect, it, vi } from 'vitest'
import handler from '../netlify/functions/curator'

function post(password: unknown): Request {
  return new Request('https://example.test/api/curator', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ password }),
  })
}

afterEach(() => { vi.unstubAllEnvs() })

describe('curator password API', () => {
  it('accepts the configured shared password and rejects wrong ones', async () => {
    vi.stubEnv('CURATOR_TOKEN', 'test-curator-password')
    const ok = await handler(post('test-curator-password'))
    expect(ok.status).toBe(200)
    expect(await ok.json()).toEqual({ ok: true })
    expect((await handler(post('wrong'))).status).toBe(403)
    expect((await handler(post(''))).status).toBe(400)
  })

  it('reports missing configuration and rejects invalid methods', async () => {
    vi.stubEnv('CURATOR_TOKEN', '')
    expect((await handler(post('anything'))).status).toBe(503)
    expect((await handler(new Request('https://example.test/api/curator'))).status).toBe(405)
  })
})
