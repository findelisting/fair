// Signs tests in through the real login endpoint (ADR 0007, decision 1).
// The password comes from .env.local (DEMO_DASHBOARD_PASSWORD); it is never written into a test.
import { loadEnvConfig } from '@next/env'
import type { APIRequestContext, BrowserContext } from '@playwright/test'

export function demoPassword(): string {
  loadEnvConfig(process.cwd(), false, { info: () => {}, error: console.error })
  const p = process.env.DEMO_DASHBOARD_PASSWORD
  if (!p) throw new Error('DEMO_DASHBOARD_PASSWORD must be set in .env.local for the dashboard tests.')
  return p
}

/** Returns the session cookie as a "name=value" string for API requests. */
export async function sessionCookie(request: APIRequestContext): Promise<string> {
  const res = await request.post('/api/login', { form: { password: demoPassword(), next: '/dashboard' }, maxRedirects: 0 })
  const setCookie = res.headers()['set-cookie'] ?? ''
  const m = setCookie.match(/finde_demo_session=([^;]+)/)
  if (res.status() !== 303 || !m) throw new Error(`Login failed: ${res.status()}`)
  return `finde_demo_session=${m[1]}`
}

/**
 * Runs demo-state actions through the real endpoint (ADR 0013, decision 2) and returns the resulting
 * state cookie as "name=value".
 */
export async function stateCookie(request: APIRequestContext, session: string, actions: string[]): Promise<string> {
  let state = ''
  for (const action of actions) {
    const res = await request.post('/api/demo-state', {
      form: { action, next: '/dashboard' },
      headers: { cookie: [session, state].filter(Boolean).join('; ') },
      maxRedirects: 0,
    })
    const m = (res.headers()['set-cookie'] ?? '').match(/finde_demo_state=([^;]+)/)
    if (res.status() !== 303 || !m) throw new Error(`demo-state ${action} failed: ${res.status()}`)
    state = `finde_demo_state=${m[1]}`
  }
  return state
}

/**
 * Puts the session cookie into a browser context. By default the demo state is "welcome seen, website
 * connected", so tests written before ADR 0013 see the dashboard they expect (decision 9).
 * Pass `state: 'fresh'` for the first-visit state.
 */
export async function signInContext(
  context: BrowserContext,
  request: APIRequestContext,
  baseURL: string,
  opts: { state?: 'ready' | 'fresh' } = {},
): Promise<void> {
  const session = await sessionCookie(request)
  const cookies = [session]
  if (opts.state !== 'fresh') cookies.push(await stateCookie(request, session, ['welcome-done', 'connect-web']))
  await context.addCookies(
    cookies.map((c) => {
      const i = c.indexOf('=')
      return { name: c.slice(0, i), value: c.slice(i + 1), url: baseURL }
    }),
  )
}
