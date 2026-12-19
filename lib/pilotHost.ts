// Pilot host routing (ADR 0015, step 3). Pure module: runs in the proxy and in unit tests.
import { RESERVED_SLUGS } from './companyConfig'

/** Request header the proxy sets to the pilot company of the host. Any incoming copy is removed first. */
export const COMPANY_HEADER = 'x-finde-company'

/** Request header the proxy sets to "admin" on the admin pages, for the banner. Any incoming copy is removed. */
export const AREA_HEADER = 'x-finde-area'

const SLUG = /^[a-z0-9][a-z0-9-]{1,29}$/

type Env = Record<string, string | undefined>

/**
 * Domains whose subdomains are pilot companies: PILOT_DOMAINS (comma-separated), default thefinde.com.
 * Outside production, "localhost" is added, so http://example.localhost:3000 works in development.
 */
export function pilotDomains(env: Env = process.env): string[] {
  const list = (env.PILOT_DOMAINS || 'thefinde.com')
    .split(',')
    .map((d) => d.trim().toLowerCase().replace(/^\.+|\.+$/g, ''))
    .filter(Boolean)
  if (env.VERCEL_ENV !== 'production' && !list.includes('localhost')) list.push('localhost')
  return list
}

/** The domain company subdomains are made on: the first entry of PILOT_DOMAINS, default thefinde.com. */
export function primaryPilotDomain(env: Env = process.env): string {
  return pilotDomains({ ...env, VERCEL_ENV: 'production' })[0] ?? 'thefinde.com'
}

/**
 * Where a pilot company's pages live. Production: https://<company>.<primary domain>. Elsewhere the request's own
 * origin when it is already that company's host, otherwise <company>.localhost on the request's port (development).
 */
export function pilotOrigin(company: string, requestUrl: string, env: Env = process.env): string {
  if (env.VERCEL_ENV === 'production') return `https://${company}.${primaryPilotDomain(env)}`
  const own = new URL(requestUrl)
  if (pilotSlugFromHost(own.host, pilotDomains(env)) === company) return own.origin
  return `${own.protocol}//${company}.localhost${own.port ? `:${own.port}` : ''}`
}

/** The pilot company slug of a Host header, or null for any other host (the fairafric demo, previews, IPs). */
export function pilotSlugFromHost(host: string | null | undefined, domains: string[]): string | null {
  if (!host) return null
  const name = host.trim().toLowerCase().replace(/:\d+$/, '').replace(/\.$/, '')
  for (const d of domains) {
    if (!name.endsWith(`.${d}`)) continue
    const sub = name.slice(0, -(d.length + 1))
    if (sub.includes('.') || !SLUG.test(sub) || RESERVED_SLUGS.has(sub)) return null
    return sub
  }
  return null
}

/** What a pilot host may serve. Everything else answers 404 there. */
export type PilotRoute = { kind: 'home' } | { kind: 'pass'; dashboard: boolean } | { kind: 'none' }

const PILOT_PREFIXES = ['/d/', '/r/', '/p/', '/f/', '/c/', '/o/', '/v/']

export function pilotRoute(pathname: string): PilotRoute {
  if (pathname === '/') return { kind: 'home' }
  if (pathname === '/code-inactive') return { kind: 'pass', dashboard: false }
  // Public product agent (ADR 0018). Exists on company hosts only.
  if (pathname === '/api/ask') return { kind: 'pass', dashboard: false }
  const prefix = PILOT_PREFIXES.find((p) => pathname.startsWith(p) && pathname.length > p.length)
  if (!prefix) return { kind: 'none' }
  return { kind: 'pass', dashboard: prefix === '/d/' }
}

/** Paths behind the demo password (ADR 0007, decision 1), including the pilot admin pages (ADR 0015, step 4). */
export function isGatedPath(pathname: string): boolean {
  return (
    pathname === '/dashboard' || pathname.startsWith('/dashboard/') ||
    pathname === '/admin' || pathname.startsWith('/admin/') ||
    pathname.startsWith('/api/dashboard') || pathname.startsWith('/api/agent') ||
    pathname.startsWith('/api/insight-check') || pathname === '/api/demo-state'
  )
}
