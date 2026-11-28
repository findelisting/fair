import { expect, test } from '@playwright/test'
import { sessionCookie, stateCookie } from './support/auth'

// Slice 13 demo-state endpoint (ADR 0013, spec docs/specs/slice-13-data-origin.md).

test('S-3: the endpoint is behind the gate', async ({ request }) => {
  const res = await request.post('/api/demo-state', { form: { action: 'restart', next: '/dashboard' }, maxRedirects: 0 })
  expect(res.status()).toBe(401)
  expect(res.headers()['set-cookie']).toBeUndefined()
})

test('S-5: an action sets one hardened cookie and goes back to a same-site path only', async ({ request }) => {
  const session = await sessionCookie(request)
  const res = await request.post('/api/demo-state', {
    form: { action: 'welcome-done', next: '/dashboard?view=collection&id=vegan-creamy' },
    headers: { cookie: session },
    maxRedirects: 0,
  })
  expect(res.status()).toBe(303)
  expect(res.headers()['cache-control']).toContain('no-store')
  expect(new URL(res.headers()['location'], 'http://x').search).toBe('?view=collection&id=vegan-creamy')
  const cookie = res.headers()['set-cookie']
  expect(cookie).toMatch(/finde_demo_state=s1\.1\./)
  expect(cookie).toMatch(/HttpOnly/i)
  expect(cookie).toMatch(/SameSite=Lax/i)
  expect(cookie).toMatch(/Path=\//)
  expect(cookie).toMatch(/Max-Age=604800/)

  const evil = await request.post('/api/demo-state', { form: { action: 'restart', next: '//evil.example' }, headers: { cookie: session }, maxRedirects: 0 })
  expect(new URL(evil.headers()['location'], 'http://x').pathname).toBe('/dashboard')
})

test('S-4: actions keep the other bits; restart clears all', async ({ request }) => {
  const session = await sessionCookie(request)
  expect(await stateCookie(request, session, ['welcome-done', 'connect-web'])).toMatch(/^finde_demo_state=s1\.3\./)
  expect(await stateCookie(request, session, ['welcome-done', 'connect-web', 'disconnect-web'])).toMatch(/^finde_demo_state=s1\.1\./)
  expect(await stateCookie(request, session, ['connect-web', 'restart'])).toMatch(/^finde_demo_state=s1\.0\./)
})

test('S-6: an unknown action is refused and sets no cookie', async ({ request }) => {
  const session = await sessionCookie(request)
  for (const action of ['', 'connect', 'grant-everything']) {
    const res = await request.post('/api/demo-state', { form: { action, next: '/dashboard' }, headers: { cookie: session }, maxRedirects: 0 })
    expect(res.status(), action).toBe(400)
    expect(res.headers()['set-cookie'], action).toBeUndefined()
  }
})

test('W-1: a signed-in first visit gets the welcome screen, not the dashboard', async ({ request }) => {
  const session = await sessionCookie(request)
  const fresh = await (await request.get('/dashboard', { headers: { cookie: session } })).text()
  expect(fresh).toContain('data-testid="welcome"')
  expect(fresh).not.toContain('data-testid="panel-scans"')

  const ready = await stateCookie(request, session, ['welcome-done'])
  const page = await (await request.get('/dashboard', { headers: { cookie: `${session}; ${ready}` } })).text()
  expect(page).not.toContain('data-testid="welcome"')
  // Website not connected yet: locked, and no website numbers in the page (ADR 0013, stress test 3).
  expect(page).toContain('data-state="locked"')
  expect(page).not.toContain('data-testid="web-connected"')
  // A forged state cookie counts as the first visit.
  const forged = await (await request.get('/dashboard', { headers: { cookie: `${session}; finde_demo_state=s1.3.forged` } })).text()
  expect(forged).toContain('data-testid="welcome"')
})
