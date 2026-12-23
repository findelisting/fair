import { randomBytes } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { signInContext } from '../e2e/support/auth'
import { testDb } from '../e2e/support/db'

const CO = 'zz-k-' + randomBytes(5).toString('hex')
const SKU = CO + '-bar'

test.beforeAll(async () => {
  const { error } = await testDb().rpc('upsert_company', {
    payload: {
      company: { id: CO, name: 'Knowledge test', website: 'https://e2e.example', brand_color: '#123456', status: 'active' },
      market: { code: 'GH', name: 'Ghana' },
      campaign: { id: CO + '-pilot', name: 'Pilot', channel: 'wrapper', starts_on: '2026-12-01', ends_on: '2027-12-01' },
      skus: [{ id: SKU, name: 'Test bar', variety: '', format: '100 g', description: '' }],
      collections: [], collection_skus: [],
      codes: [{ id: SKU, label: 'Test bar', target_type: 'product', sku_id: SKU,
        campaign_id: CO + '-pilot', market: 'GH', status: 'active' }],
    },
  })
  if (error) throw new Error(error.message)
})

test.afterAll(async () => {
  const { error } = await testDb().rpc('delete_company', { p_company: CO })
  if (error) throw new Error(error.message)
})

test('staff add, approve, edit and archive an FAQ', async ({ page, context, request, baseURL }) => {
  await signInContext(context, request, baseURL!, { actions: [] })
  await page.goto('/admin/' + CO + '/knowledge')
  const question = 'How should I store the bar?'
  const record = page.locator('main > details').filter({ hasText: question })
  const summary = record.locator(':scope > summary')
  // Defaults: FAQ type, shown on the product page and used by the AI. No visibility choice to get wrong.
  await expect(page.getByLabel('Show it on the product page as an FAQ')).toBeChecked()
  await expect(page.getByLabel('Let the product AI agent answer with it')).toBeChecked()
  await page.getByRole('textbox', { name: /^Question/ }).fill(question)
  await page.getByRole('textbox', { name: /^Answer/ }).fill('Keep cool.')
  await page.getByLabel('Where this comes from').fill('Wrapper')
  await page.getByRole('button', { name: 'Save draft' }).click()
  await expect(summary).toContainText('draft / public / v1')

  await summary.click()
  await record.getByRole('button', { name: 'Approve', exact: true }).click()
  await expect(summary).toContainText('approved / public / v2')
  await summary.click()
  await record.getByRole('textbox', { name: /^Answer/ }).fill('Store in a cool, dry place.')
  await record.getByRole('button', { name: 'Approve', exact: true }).click()
  await expect(summary).toContainText('approved / public / v3')
  await summary.click()
  await expect(record.getByRole('textbox', { name: /^Answer/ })).toHaveValue('Store in a cool, dry place.')
  await record.getByRole('button', { name: 'Archive' }).click()
  await expect(summary).toContainText('archived / public / v4')
  await summary.click()
  await expect(record.locator('details')).toHaveCount(4)
  await record.locator('summary').filter({ hasText: 'v1 / draft' }).click()
  await expect(record.locator('details[open]').getByText('Keep cool.', { exact: true })).toBeVisible()
})

test('a staff-only note needs no visibility choice, and non-FAQ types cannot be shown as FAQs', async ({ page, context, request, baseURL }) => {
  await signInContext(context, request, baseURL!, { actions: [] })
  await page.goto('/admin/' + CO + '/knowledge')
  // "Add a record" is folded once records exist; records saved by the other test have their own forms below.
  const add = page.locator('main > details').filter({ hasText: 'Add a record' })
  if (!(await add.getAttribute('open') !== null)) await add.locator(':scope > summary').click()
  const form = add.locator('form')
  await form.getByLabel('Type').selectOption('spec')
  await expect(form.getByLabel(/Show it on the product page as an FAQ/)).toBeDisabled()
  await form.getByRole('textbox', { name: /^Title/ }).fill('Supplier margin')
  await form.getByRole('textbox', { name: /^Content/ }).fill('Internal only.')
  await form.getByLabel('Where this comes from').fill('Finance sheet')
  await form.getByLabel('Let the product AI agent answer with it').uncheck()
  await form.getByRole('button', { name: 'Approve', exact: true }).click()
  const summary = page.locator('main > details').filter({ hasText: 'Supplier margin' }).locator(':scope > summary')
  await expect(summary).toContainText('approved / internal / v1')
  await expect(page.getByText(/Could not save|Fill in|Tick at least/)).toHaveCount(0)
})
