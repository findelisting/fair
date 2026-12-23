// Public product agent in the shopper's browser (ADR 0018, spec platform-3a). Fake model (playwright.config.ts).
import { expect, test } from '@playwright/test'
import { testDb } from '../e2e/support/db'

const CO = 'zz-e2e-agent-ui'

async function cleanup() {
  const db = testDb()
  const { data } = await db.from('companies').select('id').eq('id', CO).maybeSingle()
  if (data) await db.rpc('delete_company', { p_company: CO })
}

test.describe.configure({ mode: 'serial' })
test.beforeAll(async () => {
  await cleanup()
  const db = testDb()
  const { error } = await db.rpc('upsert_company', {
    payload: {
      company: { id: CO, name: 'E2E Agent Foods', website: 'https://e2e.example', brand_color: '#123456', logo_path: null, status: 'active' },
      market: { code: 'GH', name: 'Ghana' },
      campaign: { id: `${CO}-pilot`, name: 'Pilot on-pack code', channel: 'wrapper', starts_on: '2026-12-01', ends_on: '2027-12-01' },
      skus: [{ id: `${CO}-bar`, name: 'Agent Bar', variety: '', format: '', description: 'A test bar.' }],
      media: [], collections: [], collection_skus: [],
      codes: [{ id: `${CO}-bar`, label: 'bar', target_type: 'product', sku_id: `${CO}-bar`, collection_id: null, target_url: null, campaign_id: `${CO}-pilot`, market: 'GH', status: 'active' }],
    },
  })
  if (error) throw new Error(error.message)
  await db.from('companies').update({ agent_enabled: true }).eq('id', CO)
  const k0 = await db.rpc('save_knowledge', {
    p_company: CO, p_id: null, p_version: 0, p_products: [`${CO}-bar`],
    p_data: { kind: 'faq', title: 'How should I store it?', body: 'Keep it cool and dry.', category: '', visibility: 'public', source: 'Label', note: '', status: 'approved', show_as_faq: true, ai: true },
  })
  if (k0.error) throw new Error(k0.error.message)
  const k = await db.rpc('save_knowledge', {
    p_company: CO, p_id: null, p_version: 0, p_products: [`${CO}-bar`],
    p_data: { kind: 'faq', title: 'Is the wrapper recyclable?', body: 'Yes, the paper wrapper goes in paper recycling.', category: '', visibility: 'public', source: 'Label', note: '', status: 'approved', show_as_faq: false, ai: true },
  })
  if (k.error) throw new Error(k.error.message)
})
test.afterAll(cleanup)

test('B-AG-1: a shopper asks on the product page and sees the answer with its source', async ({ page, baseURL }) => {
  const port = new URL(baseURL!).port
  await page.goto(`http://${CO}.localhost:${port}/p/${CO}-bar`)
  await page.getByTestId('flow-intro').click()
  // The question box is part of the product screen, no extra tap.
  await expect(page.getByTestId('ask-panel')).toBeVisible()
  await page.getByTestId('ask-input').fill('Is the wrapper recyclable?')
  await page.getByTestId('ask-send').click()
  const answer = page.getByTestId('ask-answer')
  await expect(answer).toHaveAttribute('data-status', 'answered')
  await expect(answer).toContainText('paper recycling')
  await expect(page.getByTestId('ask-sources')).toContainText('Is the wrapper recyclable? (FAQ, v1)')

  await page.getByTestId('ask-input').fill('Who designed the logo?')
  await page.getByTestId('ask-send').click()
  await expect(page.getByTestId('ask-answer').nth(1)).toHaveAttribute('data-status', 'unanswered')
  await expect(page.getByTestId('ask-answer').nth(1)).toContainText("don't have verified information")
})

test('B-AG-2: a suggested question shows the approved FAQ answer at once, with no AI call', async ({ page, baseURL }) => {
  const port = new URL(baseURL!).port
  const asks: string[] = []
  page.on('request', (r) => { if (r.url().includes('/api/ask')) asks.push(r.url()) })
  await page.goto(`http://${CO}.localhost:${port}/p/${CO}-bar`)
  await page.getByTestId('flow-intro').click()
  await page.getByTestId('ask-suggestion').filter({ hasText: 'How should I store it?' }).click()
  await expect(page.getByTestId('ask-answer')).toContainText('Keep it cool and dry.')
  await expect(page.getByTestId('ask-sources')).toContainText('How should I store it? (FAQ)')
  await expect(page.getByTestId('ask-suggestion').filter({ hasText: 'How should I store it?' })).toHaveCount(0)
  expect(asks).toEqual([])
})
