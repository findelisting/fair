import 'server-only'

// Adds and removes <company>.<pilot domain> on the demo's own Vercel project (ADR 0015, step 4).
// Needs VERCEL_TOKEN and VERCEL_PROJECT_ID (VERCEL_TEAM_ID when the project belongs to a team).
// Without them every call answers { state: 'manual' } and the admin page shows the domain to add by hand.

export type DomainState =
  | { state: 'manual'; reason: string }
  | { state: 'ready' }
  | { state: 'pending'; detail: string }
  | { state: 'missing' }
  | { state: 'error'; detail: string }

const API = 'https://api.vercel.com'
const TIMEOUT_MS = 5000

function config() {
  const token = process.env.VERCEL_TOKEN?.trim()
  const project = process.env.VERCEL_PROJECT_ID?.trim()
  const team = process.env.VERCEL_TEAM_ID?.trim()
  if (!token || !project) return null
  return { token, project, query: team ? `?teamId=${encodeURIComponent(team)}` : '' }
}

async function call(method: string, path: string, body?: unknown): Promise<{ status: number; json: Record<string, unknown> }> {
  const c = config()!
  const res = await fetch(`${API}${path}${c.query}`, {
    method,
    headers: { Authorization: `Bearer ${c.token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: 'no-store',
  })
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>
  return { status: res.status, json }
}

const message = (json: Record<string, unknown>) => {
  const e = json.error as { message?: string; code?: string } | undefined
  return (e?.message ?? e?.code ?? 'unknown error').slice(0, 200)
}

const describe = (json: Record<string, unknown>): DomainState => {
  if (json.verified === true) return { state: 'ready' }
  const v = (json.verification as { type: string; domain: string; value: string }[] | undefined)?.[0]
  return { state: 'pending', detail: v ? `Vercel asks for a ${v.type} record: ${v.domain} = ${v.value}` : 'Vercel is still verifying the domain.' }
}

export async function domainState(domain: string): Promise<DomainState> {
  const c = config()
  if (!c) return { state: 'manual', reason: 'VERCEL_TOKEN and VERCEL_PROJECT_ID are not set.' }
  try {
    const r = await call('GET', `/v9/projects/${encodeURIComponent(c.project)}/domains/${encodeURIComponent(domain)}`)
    if (r.status === 404) return { state: 'missing' }
    if (r.status !== 200) return { state: 'error', detail: message(r.json) }
    return describe(r.json)
  } catch (e) {
    return { state: 'error', detail: (e as Error).message.slice(0, 200) }
  }
}

export async function addDomain(domain: string): Promise<DomainState> {
  const c = config()
  if (!c) return { state: 'manual', reason: 'VERCEL_TOKEN and VERCEL_PROJECT_ID are not set.' }
  try {
    const r = await call('POST', `/v10/projects/${encodeURIComponent(c.project)}/domains`, { name: domain })
    if (r.status === 200) return describe(r.json)
    // Already on a project: fine if it is this one.
    const now = await domainState(domain)
    return now.state === 'missing' ? { state: 'error', detail: message(r.json) } : now
  } catch (e) {
    return { state: 'error', detail: (e as Error).message.slice(0, 200) }
  }
}

export async function removeDomain(domain: string): Promise<void> {
  const c = config()
  if (!c) return
  try {
    await call('DELETE', `/v9/projects/${encodeURIComponent(c.project)}/domains/${encodeURIComponent(domain)}`)
  } catch {
    // Best effort: a leftover domain only points at a company that no longer exists (404).
  }
}
