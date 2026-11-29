// Agent access (ADR 0014): which data scopes a question needs, and what is missing.
// Pure: no server-only imports, so unit tests and client components can use it.
import type { QuestionId } from './agent'
import { STATE_COOKIE, effectiveScopes, readState, stateOf, type AgentScope, type DemoState } from './demoState'

export const SCOPE_LABEL: Record<AgentScope, string> = {
  qr: 'Your QR data',
  connected: 'Connected sources',
  web: 'Public web references',
}

export const SCOPE_HINT: Record<AgentScope, string> = {
  qr: 'Scans, feedback answers and visits to the Finde pages, collected from your codes.',
  connected: 'Website analytics (synthetic in this demo), once your website is connected.',
  web: 'Pre-researched public listings with source and date. No live browsing.',
}

/** Scope each fixed question needs (ADR 0014, decision 3). */
export const QUESTION_SCOPE: Record<QuestionId, AgentScope> = {
  'top-packaging-at': 'qr',
  'feedback-visits-by-campaign': 'qr',
  'top-theme-dark-92': 'qr',
  'comparable-dark-bars': 'web',
}

export type BlockReason = 'not-granted' | 'website-not-connected'

export interface Missing {
  needs: AgentScope[]
  reason: BlockReason
}

/** Scopes the question needs that the client has not allowed, or null when everything is allowed. */
export function missingScopes(needs: readonly AgentScope[], st: DemoState): Missing | null {
  const allowed = effectiveScopes(st)
  const missing = needs.filter((sc) => !allowed.includes(sc))
  if (missing.length === 0) return null
  const websiteOnly = missing.every((sc) => sc === 'connected' && st.granted.includes('connected') && !st.webConnected)
  return { needs: missing, reason: websiteOnly ? 'website-not-connected' : 'not-granted' }
}

/** "Needs Public web references access." or "Connect your website first." */
export function blockedText(m: Missing): string {
  if (m.reason === 'website-not-connected') return 'Needs Connected sources: connect your website first.'
  return `Needs ${m.needs.map((sc) => SCOPE_LABEL[sc]).join(' and ')} access.`
}

/** Demo state from a request's Cookie header. Anything that does not verify is the default state. */
export async function stateFromCookieHeader(header: string | null, secret: string | undefined): Promise<DemoState> {
  const m = new RegExp(`(?:^|;\\s*)${STATE_COOKIE}=([^;]+)`).exec(header ?? '')
  let token: string | null = null
  try {
    token = m ? decodeURIComponent(m[1]) : null
  } catch {
    token = null
  }
  return stateOf(await readState(token, secret))
}
