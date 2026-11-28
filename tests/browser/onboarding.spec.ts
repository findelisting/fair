import { expect, test } from '@playwright/test'
import { signInContext } from '../e2e/support/auth'
import { E2E_LANGUAGE } from '../e2e/support/db'
import { IPHONE } from './support'

// Slice 13: welcome screen, data origin, locked website, scan receipt (ADR 0013, spec docs/specs/slice-13-data-origin.md).

test.describe('first visit', () => {
  test.beforeEach(async ({ context, request, baseURL }) => {
    await signInContext(context, request, baseURL!, { state: 'fresh' })
  })

  test('W-1 to W-3: the welcome screen explains the data and keeps the requested page', async ({ page }) => {
    await page.goto('/dashboard?view=collection&id=vegan-creamy&market=AT')
    const welcome = page.getByTestId('welcome')
    await expect(welcome).toBeVisible()
    await expect(welcome).toContainText('What a scan records')
    await expect(welcome).toContainText('What we never record')
    await expect(welcome).toContainText('What you can connect')
    await expect(welcome).toContainText('IP address (used for one minute to block abuse, never stored)')
    await page.getByTestId('welcome-continue').click()
    await expect(page).toHaveURL(/\/dashboard\?view=collection&id=vegan-creamy&market=AT$/)
    await expect(page.getByTestId('panel-scans')).toBeVisible()
    await page.reload()
    await expect(page.getByTestId('welcome')).toHaveCount(0)
  })

  test('O-1 to O-3: rows by origin; the website is locked until connected, then unlocks', async ({ page }) => {
    await page.goto('/dashboard')
    await page.getByTestId('welcome-continue').click()
    await expect(page.getByTestId('row-qr')).toContainText('From your QR codes')
    await expect(page.getByTestId('row-connected')).toContainText('Connected sources')
    await expect(page.getByTestId('pilot-tile')).toHaveCount(6)

    const web = page.getByTestId('panel-web')
    await expect(web).toHaveAttribute('data-state', 'locked')
    await expect(web).toContainText('Connect your website analytics')
    await expect(web.getByTestId('data-badge')).toHaveCount(0)
    await expect(page.locator('[data-testid="headline-tile"][data-kind="locked"]')).toHaveCount(1)
    await expect(page.locator('[data-testid="journey-step"][data-kind="locked"]')).toHaveCount(1)
    await expect(page.getByTestId('source-map-web')).toContainText('not connected')

    await web.getByTestId('connect-web').click()
    await expect(page.getByTestId('panel-web')).not.toHaveAttribute('data-state', 'locked')
    await expect(page.getByTestId('panel-web').getByTestId('data-badge')).toHaveAttribute('data-kind', 'synthetic')
    await expect(page.getByTestId('web-connected')).toContainText('Demo connection')
    await expect(page.locator('[data-kind="locked"]')).toHaveCount(0)

    await page.getByTestId('disconnect-web').click()
    await expect(page.getByTestId('panel-web')).toHaveAttribute('data-state', 'locked')
  })

  test('W-4: About the data reopens the welcome screen; Restart demo resets it and locks the website', async ({ page }) => {
    await page.goto('/dashboard')
    await page.getByTestId('welcome-continue').click()
    await page.getByTestId('connect-web').click()
    await expect(page.getByTestId('web-connected')).toBeVisible()

    await page.getByTestId('about-data').click()
    await expect(page.getByTestId('welcome')).toBeVisible()
    await page.getByTestId('welcome-continue').click()
    await expect(page.getByTestId('web-connected')).toBeVisible()

    await page.getByTestId('restart-demo').click()
    await expect(page.getByTestId('welcome')).toBeVisible()
    await page.getByTestId('welcome-continue').click()
    await expect(page.getByTestId('panel-web')).toHaveAttribute('data-state', 'locked')
  })
})

test.describe('signed in, ready', () => {
  test.beforeEach(async ({ context, request, baseURL }) => {
    await signInContext(context, request, baseURL!)
  })

  test('O-4: QR data only hides connected sources and the shop numbers, with a removable chip', async ({ page }) => {
    await page.goto('/dashboard')
    await page.getByTestId('source-toggle').getByText('QR data only').click()
    await expect(page).toHaveURL(/src=qr/)
    await expect(page.getByTestId('row-connected')).toHaveCount(0)
    await expect(page.getByTestId('headline-tile')).toHaveCount(3)
    await expect(page.getByTestId('journey-step')).toHaveCount(3)
    await page.getByRole('button', { name: 'Remove filter QR data only' }).click()
    await expect(page).not.toHaveURL(/src=qr/)
    await expect(page.getByTestId('row-connected')).toBeVisible()
  })

  test('O-6 and O-7: the scan receipt shows a live scan with device and language, and what is never stored', async ({ page, request }) => {
    const scan = await request.get('/r/d92-at', { headers: { 'user-agent': IPHONE, 'accept-language': E2E_LANGUAGE }, maxRedirects: 0 })
    expect(scan.status()).toBe(302)
    await page.goto('/dashboard')
    await page.getByTestId('open-receipt').click()
    const receipt = page.getByTestId('scan-receipt')
    await expect(receipt).toContainText('The latest live scan, as stored')
    await expect(receipt).toContainText('Mobile')
    await expect(receipt).toContainText(E2E_LANGUAGE)
    await expect(receipt).toContainText('Austria')
    await expect(receipt.getByTestId('receipt-field')).toHaveCount(7)
    await expect(receipt.getByTestId('never-recorded')).toContainText('Name, email or phone number')
  })
})
