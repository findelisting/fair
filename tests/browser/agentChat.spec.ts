import { expect, test } from '@playwright/test'
import { signInContext } from '../e2e/support/auth'

// Slice 14: permission card and guided chat (ADR 0014, spec docs/specs/slice-14-agent-chat.md).

test.describe('agent access not saved yet', () => {
  test.beforeEach(async ({ context, request, baseURL }) => {
    await signInContext(context, request, baseURL!, { actions: ['welcome-done'] })
  })

  test('B-CH-1: the card comes first; QR data is suggested; connected sources wait for the website', async ({ page }) => {
    await page.goto('/dashboard?ask=top-theme-dark-92')
    const panel = page.getByTestId('agent-panel')
    const card = panel.getByTestId('agent-permissions')
    await expect(card).toBeVisible()
    await expect(panel.getByRole('list', { name: 'Suggested questions' })).toHaveCount(0)
    await expect(panel.getByTestId('agent-answer')).toHaveCount(0)
    await expect(panel.getByTestId('agent-chat')).toHaveCount(0)

    const option = (sc: string) => card.locator(`[data-testid="agent-scope-option"][data-scope="${sc}"] input`)
    await expect(option('qr')).toBeChecked()
    await expect(option('connected')).toBeDisabled()
    await expect(card.locator('[data-scope="connected"]')).toContainText('Connect your website first')
    await expect(option('web')).not.toBeChecked()
    await expect(card).toContainText('No live browsing')

    await card.getByTestId('agent-save').click()
    await expect(page).toHaveURL(/ask=top-theme-dark-92#agent$/)
    await expect(panel.getByTestId('agent-permissions')).toHaveCount(0)
    await expect(panel.getByTestId('agent-scope-chip')).toHaveCount(1)
    await expect(panel.getByTestId('agent-scope-chip')).toHaveText('Your QR data')
    await expect(panel.getByTestId('agent-answer')).toBeVisible()
    await expect(panel.getByTestId('agent-chat')).toBeVisible()
  })

  test('B-CH-2: chat answers with covers and sources; a blocked question links to Change access', async ({ page }) => {
    await page.goto('/dashboard')
    await page.getByTestId('agent-save').click()
    const chat = page.getByTestId('agent-chat')

    await chat.getByTestId('chat-input').fill('How many scans in Austria?')
    await chat.getByTestId('chat-send').click()
    const answer = chat.getByTestId('chat-answer').last()
    await expect(answer).toHaveAttribute('data-kind', 'answer')
    await expect(answer.getByTestId('chat-covers')).toContainText('Austria')
    await expect(answer.getByTestId('source-list')).toBeVisible({ timeout: 15_000 })

    await chat.getByTestId('chat-input').fill('What do comparable bars cost?')
    await chat.getByTestId('chat-send').click()
    const blocked = chat.getByTestId('chat-answer').last()
    await expect(blocked.getByTestId('chat-blocked')).toContainText('Needs Public web references access.')
    await expect(chat.getByTestId('chat-turn')).toHaveCount(2)

    await blocked.getByTestId('chat-change-access').click()
    const card = page.getByTestId('agent-permissions')
    await expect(card).toBeVisible()
    await expect(card.locator('[data-scope="qr"] input')).toBeChecked()
    await card.locator('[data-scope="web"] input').check()
    await card.getByTestId('agent-save').click()
    await expect(page.locator('[data-testid="agent-scope-chip"][data-scope="web"]')).toBeVisible()
  })

  test('B-CH-3: an unknown question offers suggestions, and a suggestion is asked', async ({ page }) => {
    await page.goto('/dashboard')
    await page.getByTestId('agent-save').click()
    const chat = page.getByTestId('agent-chat')
    await chat.getByTestId('chat-input').fill('Should we launch a white chocolate bar?')
    await chat.getByTestId('chat-send').click()
    const reply = chat.getByTestId('chat-answer').last()
    await expect(reply.getByTestId('chat-unknown')).toHaveText("I can't answer that from your data yet.")
    const suggestions = reply.getByTestId('chat-suggestion')
    await expect(suggestions).toHaveCount(3)
    await suggestions.first().click()
    await expect(chat.getByTestId('chat-turn')).toHaveCount(2)
    await expect(chat.getByTestId('chat-answer').last()).toHaveAttribute('data-kind', 'answer')
  })
})
