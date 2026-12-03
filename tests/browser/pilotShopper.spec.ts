// The shopper flow on a pilot company's subdomain (ADR 0015, step 5):
// scan, product page, stars-and-comment feedback, thank-you page, "Visit website" click, and what never shows there.
import { createHash, randomBytes } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { testDb } from '../e2e/support/db'

const CO = 'zz-e2e-shop'
const SKU = `${CO}-bar`
const TOKEN = randomBytes(24).toString('base64url')

async function cleanup() {
  const { data } = await testDb().from('companies').select('id').eq('id', CO).maybeSingle()
  if (data) await testDb().rpc('delete_company', { p_company: CO })
}

test.describe.configure({ mode: 'serial' })

test.beforeAll(async () => {
  await cleanup()
  const { error } = await testDb().rpc('upsert_company', {
    payload: {
      company: {
        id: CO, name: 'Shop Test Foods', website: 'https://shop-test.example/', brand_color: '#7a4b2a', logo_path: null, status: 'active',
        dashboard_token_hash: createHash('sha256').update(TOKEN).digest('hex'),
      },
      market: { code: 'GH', name: 'Ghana' },
      campaign: { id: `${CO}-pilot`, name: 'Pilot on-pack code', channel: 'wrapper', starts_on: '2026-12-01', ends_on: '2027-12-01' },
      skus: [{ id: SKU, name: 'Shea Butter Bar', variety: '', format: '120 g', description: 'Hand-made in Tamale.', image_path: null, link: 'https://shop-test.example/shea' }],
      collections: [], collection_skus: [],
      codes: [{ id: SKU, label: 'Shea Butter Bar, on-pack', target_type: 'product', sku_id: SKU, collection_id: null,
                target_url: null, campaign_id: `${CO}-pilot`, market: 'GH', status: 'active' }],
    },
  })
  if (error) throw new Error(`setup: ${error.message}`)
})

test.afterAll(cleanup)

const pilotOrigin = (baseURL: string) => `http://${CO}.localhost:${new URL(baseURL).port}`

test('B-SH-1: a scan records country and city and opens the product page on the company subdomain', async ({ request, baseURL }) => {
  const res = await request.get(`/r/${SKU}`, {
    headers: { 'x-vercel-ip-country': 'GH', 'x-vercel-ip-city': 'Accra' },
    maxRedirects: 0,
  })
  expect(res.status()).toBe(302)
  expect(res.headers()['location']).toBe(`${pilotOrigin(baseURL!)}/p/${SKU}?sku=${SKU}&campaign=${CO}-pilot&market=GH`)
  await expect.poll(async () => {
    const { data } = await testDb().from('scan_events').select('company_id, country, city, device_type').eq('code_id', SKU)
    return data
  }).toEqual([expect.objectContaining({ company_id: CO, country: 'GH', city: 'Accra' })])
})

test('B-SH-2: product page, feedback with stars and comment, thank-you page', async ({ page, baseURL }) => {
  await page.goto(`${pilotOrigin(baseURL!)}/p/${SKU}`)
  await expect(page.getByTestId('pilot-banner')).toBeVisible()
  await expect(page.getByTestId('pilot-product-name')).toHaveText('Shea Butter Bar')
  await expect(page.getByText('Hand-made in Tamale.')).toBeVisible()
  await expect(page.getByTestId('pilot-website-link')).toHaveText(/Visit shop-test\.example/)

  await page.getByTestId('pilot-feedback-link').click()
  await expect(page.getByText('How do you rate this product?')).toBeVisible()
  await page.getByLabel('4 stars', { exact: true }).check({ force: true })
  await page.getByLabel(/What do you like/).fill('Lovely texture. Mail me at someone@example.com')
  await page.getByTestId('pilot-feedback-submit').click()

  await expect(page.getByTestId('pilot-thanks')).toHaveText('Thank you')
  await expect(page).toHaveURL(new RegExp(`/f/${SKU}/thanks$`))

  const { data } = await testDb().from('feedback').select('rating, free_text, company_id, campaign_id, market, taste_note').eq('sku_id', SKU)
  expect(data).toEqual([{ rating: 4, free_text: 'Lovely texture. Mail me at [removed]', company_id: CO, campaign_id: `${CO}-pilot`, market: 'GH', taste_note: '' }])
})

test('B-SH-3: "Visit website" counts the click and adds UTM tags', async ({ request, baseURL }) => {
  const res = await request.get(`/o/${SKU}`, { headers: { host: new URL(pilotOrigin(baseURL!)).host }, maxRedirects: 0 })
  expect(res.status()).toBe(302)
  expect(res.headers()['location']).toBe(`https://shop-test.example/shea?utm_source=finde&utm_medium=qr&utm_campaign=${CO}-pilot&utm_content=${SKU}`)
  await expect.poll(async () => {
    const { count } = await testDb().from('clicks').select('id', { count: 'exact', head: true }).eq('company_id', CO)
    return count
  }).toBe(1)
})

test('B-SH-4: the dashboard shows the scan', async ({ page, baseURL }) => {
  await page.goto(`${pilotOrigin(baseURL!)}/d/${TOKEN}`)
  await expect(page.getByTestId('scan-total')).toContainText('1')
  await expect(page.getByTestId('feedback-total')).toContainText('1')
  await expect(page.getByTestId('rating-avg')).toContainText('4 / 5')
  await expect(page.getByTestId('click-total')).toContainText('1')
  await expect(page.getByTestId('scans-by-city')).toContainText('Accra, GH')
  await expect(page.getByTestId('scans-by-country')).toContainText('Ghana')
  await expect(page.getByTestId('comments')).toContainText('Lovely texture. Mail me at [removed]')
  await expect(page.getByTestId('utm-example')).toContainText('utm_source=finde')
  await expect(page.getByTestId('sources-table')).toContainText('QR scans')
  await expect(page.locator('#agent')).toContainText('Not enough data yet')
  await expect(page.locator('#ideas')).toContainText('No ideas yet')
})

test('B-SH-5: fairafric pages never show on the pilot host, pilot pages never on the demo host', async ({ request, baseURL }) => {
  const pilot = { host: new URL(pilotOrigin(baseURL!)).host }
  expect((await request.get('/p/dark-92', { headers: pilot })).status()).toBe(404)
  expect((await request.get('/f/dark-92', { headers: pilot })).status()).toBe(404)
  expect((await request.get('/c/vegan-creamy', { headers: pilot })).status()).toBe(404)
  expect((await request.get(`/p/${SKU}`)).status()).toBe(404)
  expect((await request.get(`/o/${SKU}`, { maxRedirects: 0 })).status()).toBe(404)
})

test('B-SH-6: a paused pilot code shows "code not active" on its own host and records nothing', async ({ request, baseURL }) => {
  await testDb().from('codes').update({ status: 'inactive' }).eq('id', SKU)
  const res = await request.get(`/r/${SKU}`, { maxRedirects: 0 })
  expect(res.headers()['location']).toBe(`${pilotOrigin(baseURL!)}/code-inactive`)
  const { count } = await testDb().from('scan_events').select('id', { count: 'exact', head: true }).eq('company_id', CO)
  expect(count).toBe(1)
})

test('B-SH-7: feedback also works with JavaScript off', async ({ browser, baseURL }) => {
  await testDb().from('codes').update({ status: 'active' }).eq('id', SKU)
  const ctx = await browser.newContext({ javaScriptEnabled: false })
  const page = await ctx.newPage()
  await page.goto(`${pilotOrigin(baseURL!)}/f/${SKU}`)
  await page.getByLabel('5 stars', { exact: true }).check({ force: true })
  await page.getByTestId('pilot-feedback-submit').click()
  await expect(page.getByTestId('pilot-thanks')).toHaveText('Thank you')
  await ctx.close()
  const { data } = await testDb().from('feedback').select('rating').eq('sku_id', SKU).eq('rating', 5)
  expect(data).toHaveLength(1)
})
