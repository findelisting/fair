// Pilot admin form, end to end in a browser (ADR 0015, step 4).
// Creates a throwaway company with a photo, opens its dashboard on its own subdomain, edits, pauses and deletes it.
import { expect, test } from '@playwright/test'
import { signInContext } from '../e2e/support/auth'
import { testDb } from '../e2e/support/db'

const CO = 'zz-e2e-admin'
const BUCKET = 'pilot-images'
// 2x2 red PNG.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP4z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==', 'base64')

async function cleanup() {
  const db = testDb()
  const { data } = await db.from('companies').select('id').eq('id', CO).maybeSingle()
  if (data) await db.rpc('delete_company', { p_company: CO })
  const { data: files } = await db.storage.from(BUCKET).list(CO)
  if (files?.length) await db.storage.from(BUCKET).remove(files.map((f) => `${CO}/${f.name}`))
}

test.describe.configure({ mode: 'serial' })
test.beforeAll(cleanup)
test.afterAll(cleanup)

test.beforeEach(async ({ context, request, baseURL }) => {
  await signInContext(context, request, baseURL!, { actions: [] })
})

test('B-AD-1: the admin pages need the demo password', async ({ browser, baseURL }) => {
  const fresh = await browser.newContext()
  const page = await fresh.newPage()
  await page.goto(`${baseURL}/admin/new`)
  await expect(page).toHaveURL(/\/login\?next=%2Fadmin%2Fnew/)
  await fresh.close()
})

test('B-AD-2: wrong fields are shown next to each field, nothing is saved', async ({ page }) => {
  await page.goto('/admin/new')
  await page.getByLabel('Website', { exact: true }).fill('http://not-secure.example')
  await page.getByTestId('save-company').click()
  await expect(page.getByText('Enter the company name')).toBeVisible()
  await expect(page.getByText('Enter the website')).toBeVisible()
  await expect(page.getByText('Enter the product name')).toBeVisible()
  const { count } = await testDb().from('companies').select('id', { count: 'exact', head: true }).eq('id', CO)
  expect(count).toBe(0)
})

let dashboardLink = ''

test('B-AD-3: creating a company makes its QR code, dashboard link and stored photo', async ({ page }) => {
  await page.goto('/admin/new')
  await page.getByLabel('Company name').fill('E2E Admin Foods')
  await expect(page.getByLabel('Subdomain')).toHaveValue('e2e-admin-foods')
  await page.getByLabel('Subdomain').fill(CO)
  await page.getByLabel('Website', { exact: true }).fill('e2e.example')
  await page.getByLabel('Product name', { exact: true }).fill('Test Bar')
  await page.getByLabel('Size (optional)').fill('100 g')
  await page.locator('#p0-image').setInputFiles({ name: 'bar.png', mimeType: 'image/png', buffer: PNG })
  await page.getByTestId('save-company').click()

  await expect(page).toHaveURL(new RegExp(`/admin/${CO}$`))
  await expect(page.getByTestId('admin-company-name')).toHaveText('E2E Admin Foods')
  dashboardLink = (await page.getByTestId('dashboard-link').textContent()) ?? ''
  expect(dashboardLink).toMatch(new RegExp(`^https://${CO}\\.thefinde\\.com/d/[A-Za-z0-9_-]{32}$`))
  await expect(page.getByTestId('admin-qr')).toHaveCount(1)
  await expect(page.getByTestId('admin-qr')).toHaveAttribute('data-url', `https://${CO}.thefinde.com/r/${CO}-test-bar`)

  const { data: sku } = await testDb().from('skus').select('image_path, link, format').eq('id', `${CO}-test-bar`).single()
  expect(sku?.image_path).toMatch(new RegExp(`/storage/v1/object/public/${BUCKET}/${CO}/[0-9a-f-]+\\.(webp|png)$`))
  expect(sku?.link).toBe('https://e2e.example/')
  expect(sku?.format).toBe('100 g')
})

test('B-AD-4: the dashboard link opens on the company subdomain', async ({ page, baseURL }) => {
  const port = new URL(baseURL!).port
  const token = dashboardLink.split('/d/')[1]
  await page.goto(`http://${CO}.localhost:${port}/d/${token}`)
  await expect(page.getByTestId('dashboard-company')).toHaveText('E2E Admin Foods')
  await expect(page.getByText('Waiting for your first scan')).toBeVisible()
})

test('B-AD-5: the same subdomain cannot be taken twice', async ({ page }) => {
  await page.goto('/admin/new')
  await page.getByLabel('Company name').fill('Copy Cat')
  await page.getByLabel('Subdomain').fill(CO)
  await page.getByLabel('Website', { exact: true }).fill('copy.example')
  await page.getByLabel('Product name', { exact: true }).fill('Bar')
  await page.getByTestId('save-company').click()
  await expect(page.getByText('This subdomain is taken')).toBeVisible()
})

test('B-AD-6: editing keeps the first code and adds one for the new product', async ({ page }) => {
  await page.goto(`/admin/${CO}/edit`)
  await expect(page.getByLabel('Subdomain')).toBeDisabled()
  await page.getByRole('button', { name: 'Add product' }).click()
  await page.locator('#p1-name').fill('Second Bar')
  await page.getByTestId('save-company').click()
  await expect(page).toHaveURL(new RegExp(`/admin/${CO}$`))
  const urls = await page.getByTestId('admin-qr').evaluateAll((els) => els.map((e) => e.getAttribute('data-url')))
  expect(urls.sort()).toEqual([`https://${CO}.thefinde.com/r/${CO}-second-bar`, `https://${CO}.thefinde.com/r/${CO}-test-bar`])
  // The photo of the first product survived the edit.
  const { data: sku } = await testDb().from('skus').select('image_path').eq('id', `${CO}-test-bar`).single()
  expect(sku?.image_path).toContain(`/${BUCKET}/${CO}/`)
})

test('B-AD-9: the scan experience steps and video link are saved and shown again', async ({ page }) => {
  await page.goto(`/admin/${CO}/edit`)
  const steps = page.getByTestId('flow-fields')
  await expect(steps.getByRole('checkbox')).toHaveCount(4)
  await steps.getByLabel(/Product story/).uncheck()
  await page.getByLabel('Video link (optional)').fill('http://insecure.example/v')
  await page.getByTestId('save-company').click()
  await expect(page.getByText('Enter an https:// address, for example a YouTube link.')).toBeVisible()
  await page.getByLabel('Video link (optional)').fill('youtube.com/watch?v=e2e')
  await page.getByTestId('save-company').click()
  await expect(page).toHaveURL(new RegExp(`/admin/${CO}$`))
  const { data } = await testDb().from('companies').select('flow_steps, video_url').eq('id', CO).single()
  expect(data).toEqual({ flow_steps: ['rate', 'video', 'shop'], video_url: 'https://youtube.com/watch?v=e2e' })
  await page.goto(`/admin/${CO}/edit`)
  await expect(steps.getByLabel(/Product story/)).not.toBeChecked()
  await expect(page.getByLabel('Video link (optional)')).toHaveValue('https://youtube.com/watch?v=e2e')
})

test('B-AD-7: pause switches every code off; a new link replaces the old one', async ({ page }) => {
  await page.goto(`/admin/${CO}`)
  await page.getByRole('button', { name: 'Pause' }).click()
  await expect(page.getByText('Paused', { exact: true })).toBeVisible()
  const { data: codes } = await testDb().from('codes').select('status').eq('company_id', CO)
  expect(codes?.every((c) => c.status === 'inactive')).toBe(true)
  await page.getByRole('button', { name: 'Resume' }).click()
  await expect(page.getByText('Paused', { exact: true })).toHaveCount(0)

  await page.getByRole('button', { name: /Make a new link/ }).click()
  await expect(page.getByText('New link made')).toBeVisible()
  const fresh = (await page.getByTestId('dashboard-link').textContent()) ?? ''
  expect(fresh).not.toBe(dashboardLink)
})

test('B-AD-8: delete needs the exact id, then removes data and photos', async ({ page }) => {
  await page.goto(`/admin/${CO}`)
  await page.getByLabel(/to confirm/).fill('nope')
  await page.getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByText('The name did not match')).toBeVisible()
  await page.getByLabel(/to confirm/).fill(CO)
  await page.getByRole('button', { name: 'Delete' }).click()
  await expect(page).toHaveURL(/\/admin\?deleted=1/)
  const { count } = await testDb().from('skus').select('id', { count: 'exact', head: true }).eq('company_id', CO)
  expect(count).toBe(0)
  const { data: files } = await testDb().storage.from(BUCKET).list(CO)
  expect(files ?? []).toHaveLength(0)
})
