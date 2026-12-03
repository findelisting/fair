import { expect, test } from '@playwright/test'
import { E2E_LANGUAGE } from './support/db'

// Course showcase (spec docs/specs/showcase.md). Real demo database.
// The test scan is tagged with accept-language x-e2e, so the global teardown deletes it.

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'

async function counts(request: import('@playwright/test').APIRequestContext) {
  const res = await request.get('/api/showcase')
  expect(res.status()).toBe(200)
  return (await res.json()) as { scans: number; feedback: number }
}

test('SC-1: /showcase is public, sets no cookie and shows the demo banner', async ({ request }) => {
  const res = await request.get('/showcase', { maxRedirects: 0 })
  expect(res.status()).toBe(200)
  expect(res.headers()['set-cookie']).toBeUndefined()
  const html = await res.text()
  expect(html).toContain('Demo prototype, synthetic data')
  expect(html).toContain('/r/d92-at')
})

test('SC-2: /api/showcase returns counts and recent events only, never cached', async ({ request }) => {
  const res = await request.get('/api/showcase')
  expect(res.status()).toBe(200)
  expect(res.headers()['cache-control']).toContain('no-store')
  expect(res.headers()['set-cookie']).toBeUndefined()
  const body = await res.json()
  expect(Object.keys(body).sort()).toEqual(['asOf', 'feedback', 'recent', 'scans'])
  expect(typeof body.scans).toBe('number')
  expect(typeof body.feedback).toBe('number')
  expect(body.recent.length).toBeLessThanOrEqual(6)
  for (const e of body.recent) {
    expect(Object.keys(e).sort()).toEqual(['detail', 'kind', 'label', 'market', 'ts'])
    expect(['scan', 'feedback']).toContain(e.kind)
  }
  // No free text, contact or network fields anywhere in the answer.
  expect(JSON.stringify(body)).not.toMatch(/free_text|email|phone|"ip"|user_agent/i)
})

test('SC-3: a scan of the demo code shows in the showcase count within 10 seconds', async ({ request }) => {
  const before = await counts(request)
  const scan = await request.get('/r/d92-at', { headers: { 'user-agent': IPHONE, 'accept-language': E2E_LANGUAGE }, maxRedirects: 0 })
  expect(scan.status()).toBe(302)
  await expect.poll(async () => (await counts(request)).scans, { timeout: 10_000 }).toBeGreaterThan(before.scans)
})
