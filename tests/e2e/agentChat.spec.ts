import { expect, test, type APIRequestContext } from '@playwright/test'
import { READY_ACTIONS, sessionCookie, stateCookie } from './support/auth'

// Slice 14 guided chat API and agent access (ADR 0014, spec docs/specs/slice-14-agent-chat.md).
// Real database; checks shapes and sources, never exact numbers.

async function chat(request: APIRequestContext, cookie: string, text: string) {
  return request.post('/api/agent/chat', { data: { text }, headers: { cookie } })
}

async function cookieWith(request: APIRequestContext, actions: string[]): Promise<string> {
  const session = await sessionCookie(request)
  return actions.length ? `${session}; ${await stateCookie(request, session, actions)}` : session
}

test('E-CH-1: without a session the chat API is refused', async ({ request }) => {
  expect((await request.post('/api/agent/chat', { data: { text: 'scans' } })).status()).toBe(401)
})

test('E-CH-2: with no access granted, data questions are blocked on the server', async ({ request }) => {
  const cookie = await cookieWith(request, ['welcome-done'])
  const res = await chat(request, cookie, 'How many scans in Austria?')
  expect(res.status()).toBe(403)
  expect(await res.json()).toMatchObject({ kind: 'blocked', needs: ['qr'], reason: 'not-granted' })
  const fixed = await request.get('/api/agent?q=top-theme-dark-92', { headers: { cookie } })
  expect(fixed.status()).toBe(403)
  expect(await fixed.json()).toMatchObject({ kind: 'blocked', needs: ['qr'] })
})

test('E-CH-3: QR data only: scans answer with sources; prices and website are blocked', async ({ request }) => {
  const cookie = await cookieWith(request, ['welcome-done', 'connect-web', 'agent-access:qr'])
  const ok = await chat(request, cookie, 'How many scans in Austria?')
  expect(ok.status()).toBe(200)
  const a = await ok.json()
  expect(a.kind).toBe('answer')
  expect(a.text).toMatch(/scans? in Austria\.$/)
  expect(a.covers).toContain('Austria')
  expect(a.scopes).toEqual(['qr'])
  expect(a.sources[0].detail).toMatch(/[1-9][\d,]* scans \(/)

  const prices = await chat(request, cookie, 'What do comparable bars cost?')
  expect(prices.status()).toBe(403)
  expect((await prices.json()).needs).toEqual(['web'])
  const web = await chat(request, cookie, 'website sessions by market')
  expect(web.status()).toBe(403)
  expect((await web.json()).needs).toEqual(['connected'])
  expect((await request.get('/api/agent?q=comparable-dark-bars', { headers: { cookie } })).status()).toBe(403)
})

test('E-CH-4: connected sources granted but the website disconnected: blocked with the reason', async ({ request }) => {
  const cookie = await cookieWith(request, ['welcome-done', 'agent-access:qr,connected'])
  const res = await chat(request, cookie, 'website sessions by market')
  expect(res.status()).toBe(403)
  expect(await res.json()).toMatchObject({ needs: ['connected'], reason: 'website-not-connected' })
})

test('E-CH-5: an unknown question gets the fixed reply with three suggestions', async ({ request }) => {
  const cookie = await cookieWith(request, READY_ACTIONS)
  const res = await chat(request, cookie, 'Should we launch a white chocolate bar?')
  expect(res.status()).toBe(200)
  const body = await res.json()
  expect(body.kind).toBe('unknown')
  expect(body.suggestions).toHaveLength(3)
})

test('E-CH-6: bad input is refused; replies are never cached and set no cookie', async ({ request }) => {
  const cookie = await cookieWith(request, READY_ACTIONS)
  const form = await request.post('/api/agent/chat', { form: { text: 'scans' }, headers: { cookie } })
  expect(form.status()).toBe(415)
  const replies = [form, await chat(request, cookie, ''), await chat(request, cookie, 'x'.repeat(201)), await chat(request, cookie, 'scans by market')]
  expect(replies.map((r) => r.status())).toEqual([415, 400, 400, 200])
  for (const r of replies) {
    expect(r.headers()['cache-control']).toContain('no-store')
    expect(r.headers()['set-cookie']).toBeUndefined()
  }
})

test('E-CH-7: with everything allowed, website shop clicks come back synthetic, and prices with listings', async ({ request }) => {
  const cookie = await cookieWith(request, READY_ACTIONS)
  const clicks = await (await chat(request, cookie, 'shop clicks by bar')).json()
  expect(clicks.kind).toBe('answer')
  expect(clicks.text).toMatch(/ leads with [\d,]+ of [\d,]+ shop clicks/)
  expect(clicks.sources[0]).toMatchObject({ name: 'Website analytics (demo connection)', kind: 'synthetic' })
  const prices = await (await chat(request, cookie, 'What do comparable bars cost?')).json()
  expect(prices.kind).toBe('answer')
  for (const s of prices.sources) expect(s.url).toMatch(/^https:\/\//)
})
