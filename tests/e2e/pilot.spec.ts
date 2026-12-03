// Pilot hosts and the token dashboard (ADR 0015, step 3).
// A throwaway pilot company is created for this file and removed afterwards, with everything it collected.
import { createHash, randomBytes } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { E2E_LANGUAGE, testDb } from './support/db'

const CO = 'zz-e2e-co'
const TOKEN = randomBytes(24).toString('base64url')
const port = new URL(process.env.E2E_BASE_URL ?? 'http://localhost:3100').port || '80'
const host = (slug: string) => ({ host: `${slug}.localhost:${port}` })

async function removeCompany() {
  const db = testDb()
  for (const table of ['clicks', 'scan_events', 'page_views', 'feedback', 'codes']) {
    const { error } = await db.from(table).delete().eq('company_id', CO)
    if (error) throw new Error(`cleanup ${table}: ${error.message}`)
  }
  const { data: cols } = await db.from('collections').select('id').eq('company_id', CO)
  if (cols?.length) await db.from('collection_skus').delete().in('collection_id', cols.map((c) => c.id))
  for (const table of ['collections', 'skus', 'campaigns']) {
    const { error } = await db.from(table).delete().eq('company_id', CO)
    if (error) throw new Error(`cleanup ${table}: ${error.message}`)
  }
  await db.from('companies').delete().eq('id', CO)
}

test.describe.configure({ mode: 'serial' })

test.beforeAll(async () => {
  await removeCompany()
  const { error } = await testDb().rpc('upsert_company', {
    payload: {
      company: {
        id: CO, name: 'E2E Test Foods', website: 'https://e2e.example', brand_color: '#123456', logo_path: null, status: 'active',
        dashboard_token_hash: createHash('sha256').update(TOKEN).digest('hex'),
      },
      market: { code: 'GH', name: 'Ghana' },
      campaign: { id: `${CO}-pilot`, name: 'Pilot on-pack code', channel: 'wrapper', starts_on: '2026-12-01', ends_on: '2027-12-01' },
      skus: [{ id: `${CO}-bar`, name: 'Test Bar', variety: '', format: '100 g', description: '' }],
      collections: [], collection_skus: [],
      codes: [{ id: `${CO}-bar`, label: 'Test Bar, on-pack', target_type: 'product', sku_id: `${CO}-bar`, collection_id: null,
                target_url: null, campaign_id: `${CO}-pilot`, market: 'GH', status: 'active' }],
    },
  })
  if (error) throw new Error(`setup: ${error.message}`)
})

test.afterAll(removeCompany)

test('E-PI-1: the company subdomain shows its home page with the pilot banner', async ({ request }) => {
  const res = await request.get('/', { headers: host(CO) })
  expect(res.status()).toBe(200)
  const html = await res.text()
  expect(html).toContain('E2E Test Foods')
  expect(html).toContain('Test Bar')
  expect(html).toContain('data-testid="pilot-banner"')
  expect(html).not.toContain('data-testid="demo-banner"')
})

test('E-PI-2: the dashboard link opens on its own subdomain, with six tabs, an empty overview and no referrer', async ({ request }) => {
  const res = await request.get(`/d/${TOKEN}`, { headers: host(CO) })
  expect(res.status()).toBe(200)
  expect(res.headers()['referrer-policy']).toBe('no-referrer')
  expect(res.headers()['cache-control']).toContain('no-store')
  const html = await res.text()
  for (const tab of ['Overview', 'QR data', 'Connected', 'Agent', 'Ideas', 'Sources']) expect(html).toContain(`>${tab}</a>`)
  expect(html).toContain('Waiting for your first scan')
})

test('E-PI-3: a scan shows on the dashboard', async ({ request }) => {
  const { error } = await testDb().from('scan_events').insert({
    code_id: `${CO}-bar`, sku_id: `${CO}-bar`, campaign_id: `${CO}-pilot`, market: 'GH', device_type: 'mobile', language: E2E_LANGUAGE,
  })
  if (error) throw new Error(error.message)
  const html = await (await request.get(`/d/${TOKEN}`, { headers: host(CO) })).text()
  expect(html).toMatch(/data-testid="scan-total"[^>]*>[\s\S]*?>1<\/span>/)
})

test('E-PI-4: a wrong token, a token on another subdomain, and the demo host all answer 404', async ({ request }) => {
  const wrong = randomBytes(24).toString('base64url')
  expect((await request.get(`/d/${wrong}`, { headers: host(CO) })).status()).toBe(404)
  expect((await request.get(`/d/short`, { headers: host(CO) })).status()).toBe(404)
  expect((await request.get(`/d/${TOKEN}`, { headers: host('example') })).status()).toBe(404)
  expect((await request.get(`/d/${TOKEN}`)).status()).toBe(404)
  expect((await request.get(`/co/${CO}`)).status()).toBe(404)
})

test('E-PI-5: the fairafric dashboard, login and APIs do not exist on a pilot host', async ({ request }) => {
  for (const path of ['/dashboard', '/dashboard/codes', '/login', '/api/dashboard', `/co/${CO}`]) {
    expect((await request.get(path, { headers: host(CO), maxRedirects: 0 })).status(), path).toBe(404)
  }
})

test('E-PI-6: a visitor cannot pick a company by sending the header themselves', async ({ request }) => {
  const res = await request.get('/', { headers: { 'x-finde-company': CO } })
  const html = await res.text()
  expect(html).toContain('data-testid="demo-banner"')
  expect(html).not.toContain('E2E Test Foods')
  expect((await request.get(`/d/${TOKEN}`, { headers: { 'x-finde-company': CO } })).status()).toBe(404)
})

test('E-PI-7: the fairafric demo is unchanged: home and the gated dashboard', async ({ request }) => {
  const home = await request.get('/')
  expect(home.status()).toBe(200)
  expect(await home.text()).toContain('data-testid="demo-banner"')
  const dash = await request.get('/dashboard', { maxRedirects: 0 })
  expect(dash.status()).toBe(307)
  expect(dash.headers()['location']).toContain('/login')
})
