import { expect, test } from '@playwright/test'
import { POST } from '../../app/api/login/route'

// Sign-in limit (spec slice-4-dashboard.md, G-4). Calls the route directly: no server, no database.
const PASSWORD = 'unit-test-password'

test.beforeAll(() => {
  process.env.DEMO_DASHBOARD_PASSWORD = PASSWORD
  process.env.DEMO_SESSION_SECRET = 'unit-test-session-secret'
})

async function signIn(password: string, address: string) {
  const res = await POST(
    new Request('http://localhost:3000/api/login', {
      method: 'POST',
      headers: { 'x-forwarded-for': address },
      body: new URLSearchParams({ password, next: '/dashboard' }),
    }),
  )
  return { error: new URL(res.headers.get('location')!).searchParams.get('error'), cookie: res.headers.get('set-cookie') }
}

test('G-4: after 5 wrong passwords even the right one is refused, for that address only', async () => {
  for (let i = 0; i < 5; i++) expect((await signIn('wrong', '192.0.2.1')).error).toBe('wrong')
  expect(await signIn('wrong', '192.0.2.1')).toEqual({ error: 'limit', cookie: null })
  expect(await signIn(PASSWORD, '192.0.2.1')).toEqual({ error: 'limit', cookie: null })
  expect((await signIn(PASSWORD, '192.0.2.2')).cookie).toContain('finde_demo_session=')
})

test('G-4: successful sign-ins do not use up the limit', async () => {
  for (let i = 0; i < 12; i++) expect((await signIn(PASSWORD, '192.0.2.3')).cookie).toContain('finde_demo_session=')
})

test('G-4: parallel guesses cannot get past the limit', async () => {
  const results = await Promise.all(Array.from({ length: 20 }, () => signIn('wrong', '192.0.2.4')))
  expect(results.filter((r) => r.error === 'wrong')).toHaveLength(5)
  expect(results.filter((r) => r.error === 'limit')).toHaveLength(15)
})
