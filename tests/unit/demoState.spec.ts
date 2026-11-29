import { expect, test } from '@playwright/test'
import { FLAG_WEB, FLAG_WELCOME, applyAction, isStateAction, readState, signState, stateOf } from '@/lib/demoState'

// Slice 13 demo screen state (ADR 0013, spec docs/specs/slice-13-data-origin.md).
const secret = 'test-secret-0123456789abcdef'

test('S-1: any flags 0 to 255 round-trip', async () => {
  for (const flags of [0, 1, 2, 3, 128, 255]) {
    expect(await readState(await signState(flags, secret), secret)).toBe(flags)
  }
  await expect(signState(256, secret)).rejects.toThrow()
  await expect(signState(-1, secret)).rejects.toThrow()
})

test('S-2: missing, malformed, tampered and wrong-secret tokens read as 0', async () => {
  const token = await signState(3, secret)
  const [v, , sig] = token.split('.')
  expect(await readState(`${v}.1.${sig}`, secret)).toBe(0)
  expect(await readState(`${token.slice(0, -2)}AA`, secret)).toBe(0)
  expect(await readState(token, 'another-secret-0123456789')).toBe(0)
  expect(await readState(token, undefined)).toBe(0)
  for (const bad of ['', 'x', 's1..', 's1.999.' + sig, 's2.3.' + sig, undefined, null]) {
    expect(await readState(bad as string, secret)).toBe(0)
  }
})

test('S-4: each action changes one bit and keeps the others; restart clears all', () => {
  expect(applyAction(0, 'welcome-done')).toBe(FLAG_WELCOME)
  expect(applyAction(FLAG_WELCOME, 'connect-web')).toBe(FLAG_WELCOME | FLAG_WEB)
  expect(applyAction(FLAG_WELCOME | FLAG_WEB, 'disconnect-web')).toBe(FLAG_WELCOME)
  expect(applyAction(FLAG_WEB | 64, 'welcome-done')).toBe(FLAG_WEB | 64 | FLAG_WELCOME)
  expect(applyAction(255, 'restart')).toBe(0)
  expect(stateOf(0)).toMatchObject({ welcomeSeen: false, webConnected: false })
  expect(stateOf(FLAG_WELCOME | FLAG_WEB)).toMatchObject({ welcomeSeen: true, webConnected: true })
})

test('S-6: only the four actions are known', () => {
  for (const a of ['welcome-done', 'connect-web', 'disconnect-web', 'restart']) expect(isStateAction(a)).toBe(true)
  for (const a of ['', 'connect', 'RESTART', null, undefined, 3]) expect(isStateAction(a)).toBe(false)
})
