// The shopper flow on a pilot company's subdomain (ADR 0015, step 5):
// scan, intro, then the host conversation (ADR 0020: product card, greeting, chips for story, rating, video and shop),
// "Visit website" and video clicks, and what never shows there.
import { createHash, randomBytes } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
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

const chip = (page: Page, kind: string) => page.getByTestId('host-chip').and(page.locator(`[data-kind="${kind}"]`))

test('B-SH-2: intro, product card, greeting, then chips lead to the story, the rating and the shop', async ({ page, baseURL }) => {
  await page.goto(`${pilotOrigin(baseURL!)}/p/${SKU}`)
  await expect(page.getByTestId('pilot-banner')).toBeVisible()
  await expect(page.getByTestId('flow-intro')).toContainText('Thanks for choosing')
  await expect(page.getByTestId('flow-intro-name')).toHaveText('Shea Butter Bar')
  await page.getByTestId('flow-intro').click()

  await expect(page.getByTestId('pilot-product-name')).toHaveText('Shea Butter Bar')
  await expect(page.getByTestId('pilot-product-variant')).toContainText('120 g')
  // The agent is off: a greeting without AI wording, no question box.
  await expect(page.getByTestId('host-thread')).toContainText('Here is Shea Butter Bar from Shop Test Foods. Pick one below.')
  await expect(page.getByTestId('ask-input')).toHaveCount(0)
  // No video link is set, so no video chip.
  await expect(page.getByTestId('host-chip')).toHaveText(['Tell me more', 'Rate it', 'Where to buy'])

  await chip(page, 'story').click()
  await expect(page.getByTestId('host-card-story')).toContainText('Hand-made in Tamale.')

  await chip(page, 'rate').click()
  await expect(page.getByTestId('flow-comment')).toHaveCount(0)
  await page.locator('label.flow-star').nth(3).click()
  await expect(page.getByLabel('4 stars', { exact: true })).toBeChecked()
  await page.getByLabel(/Anything to add/).fill('Lovely texture. Mail me at someone@example.com')
  await page.getByTestId('pilot-feedback-submit').click()
  await expect(page.getByTestId('flow-saved')).toContainText('Rating saved')
  await expect(page.getByTestId('host-thread')).toContainText('Shop Test Foods reads every rating')

  // After rating, Where to buy comes first and the Rate chip is gone.
  await expect(page.getByTestId('host-chip').first()).toHaveText('Where to buy')
  await expect(chip(page, 'rate')).toHaveCount(0)
  await chip(page, 'shop').click()
  await expect(page.getByTestId('pilot-website-link')).toHaveText(/Visit shop-test\.example/)
  await expect(page).toHaveURL(new RegExp(`/p/${SKU}$`))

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
  expect((await request.get(`/v/${SKU}`, { maxRedirects: 0 })).status()).toBe(404)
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

test('B-SH-8: without JavaScript the product page shows the plain page with its feedback link', async ({ browser, baseURL }) => {
  const ctx = await browser.newContext({ javaScriptEnabled: false })
  const page = await ctx.newPage()
  await page.goto(`${pilotOrigin(baseURL!)}/p/${SKU}`)
  await expect(page.getByTestId('scan-flow')).toBeHidden()
  await expect(page.getByTestId('pilot-feedback-link')).toBeVisible()
  await ctx.close()
})

test('B-SH-9: video chip: skipping the comment still saves the stars; /v counts a video click', async ({ page, request, baseURL }) => {
  await testDb().from('companies').update({ video_url: 'https://video.example/shea', flow_steps: ['rate', 'video'] }).eq('id', CO)
  await page.goto(`${pilotOrigin(baseURL!)}/p/${SKU}`)
  await page.getByTestId('flow-intro').click()
  await expect(page.getByTestId('host-chip')).toHaveText(['Watch our story', 'Rate it'])
  await chip(page, 'rate').click()
  await page.locator('label.flow-star').nth(1).click()
  await page.getByTestId('flow-skip-comment').click()
  await expect(page.getByTestId('flow-saved')).toBeVisible()
  await chip(page, 'video').click()
  await expect(page.getByTestId('flow-video-link')).toHaveAttribute('href', `/v/${SKU}`)
  await expect(page.getByTestId('pilot-website-link')).toHaveCount(0)
  await expect.poll(async () => {
    const { data } = await testDb().from('feedback').select('free_text').eq('sku_id', SKU).eq('rating', 2)
    return data
  }).toEqual([{ free_text: null }])

  const res = await request.get(`/v/${SKU}`, { headers: { host: new URL(pilotOrigin(baseURL!)).host }, maxRedirects: 0 })
  expect(res.status()).toBe(302)
  expect(res.headers()['location']).toBe('https://video.example/shea')
  await expect.poll(async () => {
    const { count } = await testDb().from('clicks').select('id', { count: 'exact', head: true }).eq('company_id', CO).eq('target', 'video')
    return count
  }).toBe(1)
})

test('B-SH-10: only "rate" switched on: only the Rate chip, no story text, and /v answers 404', async ({ page, request, baseURL }) => {
  await testDb().from('companies').update({ flow_steps: ['rate'] }).eq('id', CO)
  await page.goto(`${pilotOrigin(baseURL!)}/p/${SKU}`)
  await page.getByTestId('flow-intro').click()
  await expect(page.getByTestId('pilot-product-name')).toHaveText('Shea Butter Bar')
  await expect(page.getByTestId('host-chip')).toHaveText(['Rate it'])
  await expect(page.getByText('Hand-made in Tamale.')).toHaveCount(0)
  expect((await request.get(`/v/${SKU}`, { headers: { host: new URL(pilotOrigin(baseURL!)).host }, maxRedirects: 0 })).status()).toBe(404)
})

test('B-SH-11: a YouTube video plays in its card after a tap and counts a play; nothing loads from YouTube before', async ({ page, baseURL }) => {
  await testDb().from('companies').update({ video_url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', flow_steps: ['video', 'shop'] }).eq('id', CO)
  const before = (await testDb().from('clicks').select('id', { count: 'exact', head: true }).eq('company_id', CO).eq('target', 'video')).count ?? 0
  const thirdParty: string[] = []
  page.on('request', (r) => { if (!r.url().startsWith(pilotOrigin(baseURL!))) thirdParty.push(r.url()) })
  await page.goto(`${pilotOrigin(baseURL!)}/p/${SKU}`)
  await page.getByTestId('flow-intro').click()
  await chip(page, 'video').click()
  await expect(page.getByTestId('flow-video-play')).toBeVisible()
  expect(thirdParty.filter((u) => /youtube|ytimg|google/.test(u))).toEqual([])

  await page.getByTestId('flow-video-play').click()
  await expect(page.getByTestId('flow-video-player')).toHaveAttribute('src', /^https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ\?/)
  await expect(page).toHaveURL(new RegExp(`/p/${SKU}$`))
  await expect.poll(async () => (await testDb().from('clicks').select('id', { count: 'exact', head: true }).eq('company_id', CO).eq('target', 'video')).count).toBe(before + 1)

  await chip(page, 'shop').click()
  await expect(page.getByTestId('pilot-website-link')).toBeVisible()
  await expect(page.getByTestId('flow-video-player')).toBeVisible()
})

test('B-SH-12: the intro moves on by itself and focus lands on the product name', async ({ page, baseURL }) => {
  await page.goto(`${pilotOrigin(baseURL!)}/p/${SKU}`)
  await expect(page.getByTestId('flow-intro')).toBeVisible()
  await expect(page.getByTestId('host-thread')).toBeVisible({ timeout: 5000 })
  await expect(page.getByTestId('pilot-product-name')).toBeFocused()
})

test('B-SH-13: with reduced motion the greeting and chips show at once, without typing dots', async ({ page, baseURL }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(`${pilotOrigin(baseURL!)}/p/${SKU}`)
  await page.getByTestId('flow-intro').click()
  await expect(page.getByTestId('host-chip').first()).toBeVisible({ timeout: 1000 })
  await expect(page.getByTestId('host-typing')).toHaveCount(0)
})
