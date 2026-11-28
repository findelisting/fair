// Demo screen state (ADR 0013, decision 1): welcome screen seen, website connected, and later the agent scopes.
// Token: "s1.<flags 0-255>.<base64url HMAC-SHA256 of 'state.s1.<flags>'>". No identity inside.
// Anything that does not verify reads as 0: welcome screen shown, website not connected.

export const STATE_COOKIE = 'finde_demo_state'
export const STATE_MAX_AGE_S = 7 * 24 * 3600

export const FLAG_WELCOME = 1
export const FLAG_WEB = 2

export const STATE_ACTIONS = ['welcome-done', 'connect-web', 'disconnect-web', 'restart'] as const
export type StateAction = (typeof STATE_ACTIONS)[number]

const enc = new TextEncoder()

async function sign(secret: string, flags: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const bytes = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(`state.s1.${flags}`)))
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

const validFlags = (n: number) => Number.isInteger(n) && n >= 0 && n <= 255

export async function signState(flags: number, secret: string): Promise<string> {
  if (!validFlags(flags)) throw new Error(`flags out of range: ${flags}`)
  return `s1.${flags}.${await sign(secret, flags)}`
}

export async function readState(token: string | undefined | null, secret: string | undefined): Promise<number> {
  if (!token || !secret) return 0
  const m = /^s1\.(\d{1,3})\.([A-Za-z0-9_-]{43})$/.exec(token)
  if (!m) return 0
  const flags = Number(m[1])
  if (!validFlags(flags)) return 0
  const expected = await sign(secret, flags)
  if (expected.length !== m[2].length) return 0
  let diff = 0
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ m[2].charCodeAt(i)
  return diff === 0 ? flags : 0
}

export function isStateAction(x: unknown): x is StateAction {
  return typeof x === 'string' && (STATE_ACTIONS as readonly string[]).includes(x)
}

/** New flags after an action. Each action changes one bit and keeps the others; restart clears all. */
export function applyAction(flags: number, action: StateAction): number {
  switch (action) {
    case 'welcome-done':
      return flags | FLAG_WELCOME
    case 'connect-web':
      return flags | FLAG_WEB
    case 'disconnect-web':
      return flags & ~FLAG_WEB
    case 'restart':
      return 0
  }
}

export interface DemoState {
  welcomeSeen: boolean
  webConnected: boolean
}

export const stateOf = (flags: number): DemoState => ({ welcomeSeen: (flags & FLAG_WELCOME) !== 0, webConnected: (flags & FLAG_WEB) !== 0 })
