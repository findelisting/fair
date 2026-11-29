import { expect, test } from '@playwright/test'
import { QUESTION_SCOPE, blockedText, missingScopes, stateFromCookieHeader } from '@/lib/agentAccess'
import { FLAG_AGENT_SET, FLAG_SCOPE_CONNECTED, FLAG_SCOPE_QR, FLAG_SCOPE_WEB, FLAG_WEB, applyAction, effectiveScopes, signState, stateOf } from '@/lib/demoState'

// Slice 14 agent access (ADR 0014, spec docs/specs/slice-14-agent-chat.md).
const secret = 'test-secret-0123456789abcdef'

test('A-1: agent-access saves exactly the chosen scopes; unknown ones are ignored; restart clears all', () => {
  const f = applyAction(FLAG_WEB, 'agent-access', ['qr', 'web', 'everything', 42])
  expect(f).toBe(FLAG_WEB | FLAG_AGENT_SET | FLAG_SCOPE_QR | FLAG_SCOPE_WEB)
  // Saving again replaces the scopes, it does not add to them.
  expect(applyAction(f, 'agent-access', ['connected'])).toBe(FLAG_WEB | FLAG_AGENT_SET | FLAG_SCOPE_CONNECTED)
  // Nothing chosen is a saved choice too: access set, no scope.
  expect(stateOf(applyAction(0, 'agent-access', []))).toMatchObject({ agentSet: true, granted: [] })
  expect(applyAction(f, 'restart')).toBe(0)
})

test('A-2: connected sources count only while the website is connected', () => {
  const granted = applyAction(0, 'agent-access', ['qr', 'connected'])
  expect(effectiveScopes(stateOf(granted))).toEqual(['qr'])
  expect(effectiveScopes(stateOf(granted | FLAG_WEB))).toEqual(['qr', 'connected'])
  const m = missingScopes(['connected'], stateOf(granted))
  expect(m).toEqual({ needs: ['connected'], reason: 'website-not-connected' })
  expect(blockedText(m!)).toContain('connect your website first')
})

test('A-3: fixed questions need QR data, prices need public web; missing scopes are listed', async () => {
  expect(QUESTION_SCOPE['top-packaging-at']).toBe('qr')
  expect(QUESTION_SCOPE['comparable-dark-bars']).toBe('web')
  const qrOnly = stateOf(applyAction(0, 'agent-access', ['qr']))
  expect(missingScopes(['qr'], qrOnly)).toBeNull()
  expect(missingScopes(['web'], qrOnly)).toEqual({ needs: ['web'], reason: 'not-granted' })
  expect(blockedText({ needs: ['web'], reason: 'not-granted' })).toBe('Needs Public web references access.')
  // From a Cookie header: a valid token is read; a forged or badly encoded one is the default state.
  const token = await signState(FLAG_AGENT_SET | FLAG_SCOPE_QR, secret)
  expect((await stateFromCookieHeader(`a=b; finde_demo_state=${token}`, secret)).granted).toEqual(['qr'])
  expect((await stateFromCookieHeader('finde_demo_state=s1.63.forged', secret)).agentSet).toBe(false)
  expect((await stateFromCookieHeader('finde_demo_state=%E0%A4%A', secret)).agentSet).toBe(false)
})
