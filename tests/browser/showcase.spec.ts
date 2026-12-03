import { expect, test, type Page } from '@playwright/test'

// Course showcase (spec docs/specs/showcase.md): navigation, fit to screen, live slide.

async function slideCount(page: Page): Promise<number> {
  const label = await page.locator('[aria-roledescription=slide]').getAttribute('aria-label')
  return Number(label?.match(/of (\d+)/)?.[1])
}

/** How many pixels of the current slide's content fall outside the slide area (0 when it fits). */
async function cutOff(page: Page): Promise<number> {
  return page.evaluate(() => {
    const s = document.querySelector('[aria-roledescription=slide]')!
    const area = s.getBoundingClientRect()
    let top = Infinity
    let bottom = -Infinity
    for (const el of s.querySelectorAll('*')) {
      const r = el.getBoundingClientRect()
      if (r.height) {
        top = Math.min(top, r.top)
        bottom = Math.max(bottom, r.bottom)
      }
    }
    return Math.max(0, Math.round(area.top - top), Math.round(bottom - area.bottom))
  })
}

test('SC-4: keys and buttons change slides, and the hash keeps the place', async ({ page }) => {
  await page.goto('/showcase')
  const slide = page.locator('[aria-roledescription=slide]')
  await expect(slide).toHaveAttribute('aria-label', /^Slide 1 of /)
  const total = await slideCount(page)

  await page.keyboard.press('ArrowRight')
  await expect(slide).toHaveAttribute('aria-label', `Slide 2 of ${total}`)
  await expect(page).toHaveURL(/#2$/)
  await page.keyboard.press('Space')
  await expect(slide).toHaveAttribute('aria-label', `Slide 3 of ${total}`)
  await page.getByRole('button', { name: 'Previous slide' }).click()
  await expect(slide).toHaveAttribute('aria-label', `Slide 2 of ${total}`)
  await page.keyboard.press('End')
  await expect(slide).toHaveAttribute('aria-label', `Slide ${total} of ${total}`)
  await expect(page.getByRole('button', { name: 'Next slide' })).toBeDisabled()

  await page.goto('/showcase#5')
  await page.reload()
  await expect(slide).toHaveAttribute('aria-label', `Slide 5 of ${total}`)
})

for (const [width, height] of [
  [1024, 640],
  [1280, 560],
  [1440, 900],
] as const) {
  test(`SC-5: no slide is cut off at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.goto('/showcase#1')
    await page.waitForLoadState('networkidle')
    const total = await slideCount(page)
    for (let n = 1; n <= total; n++) {
      // Fonts, images and the live counter settle, then the fit runs again.
      await expect.poll(() => cutOff(page), { message: `slide ${n}`, timeout: 5_000 }).toBeLessThanOrEqual(1)
      await page.keyboard.press('ArrowRight')
    }
  })
}

test('SC-6: the live slide shows the QR code and live counts', async ({ page }) => {
  await page.goto('/showcase')
  // Step forward until the live slide shows, so the test does not depend on its position.
  for (let n = 0; n < 20 && !(await page.getByTestId('showcase-live').isVisible()); n++) {
    await page.keyboard.press('ArrowRight')
  }
  const live = page.getByTestId('showcase-live')
  await expect(live).toBeVisible()
  await expect(page.getByRole('img', { name: /QR code for .*\/r\/d92-at/ })).toBeVisible()
  await expect(live.getByText('Live scans')).toBeVisible()
  // The poller fills in a number in place of the dash.
  await expect(live.locator('p.font-display').first()).toHaveText(/^\d+$/)
})
