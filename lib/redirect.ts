// QR redirect logic: record the scan first, then redirect (ADR 0002).
// Kept out of the route file and built from injected dependencies, following the Finde
// frontend's lib/shortLinkRedirect.ts, so every branch can be tested with fakes.
// Spec: docs/specs/slice-2-qr-redirect.md section 3.

import type { CodeTarget } from './catalog'
import { clientAddress, type Limiter } from './rateLimit'
import { pilotDomains, pilotOrigin, pilotSlugFromHost } from './pilotHost'
import { deviceType, isBot, language, scanGeo, type DeviceType } from './ua'

export type { CodeTarget } from './catalog'

export interface ScanInput {
  code: string
  record: boolean
  device: DeviceType
  language: string | null
  isBot: boolean
  /** Coarse location from the host's geo headers (ADR 0015). Never an IP address. */
  country: string | null
  city: string | null
}

type Env = Record<string, string | undefined>

export interface RedirectDeps {
  /** One database round trip: look up the code, record the scan if wanted, return the target (null if unknown). */
  recordScan(input: ScanInput, signal: AbortSignal): Promise<CodeTarget | null>
  /** Static lookup used when the database fails or is slow. */
  fallback(slug: string): CodeTarget | null
  /** Runs work after the response is sent (Next.js after()). */
  schedule(task: () => Promise<unknown>): void
  limiter: Limiter
  /** Configured origin. Used in production only when it is in ALLOWED_ORIGINS. */
  siteUrl?: string
  env?: Env
  log?(message: string): void
  /** How long the phone waits for the database. */
  budgetMs?: number
  /** When a still-running database call is aborted. */
  hardLimitMs?: number
}

export type ScanOutcome =
  | 'recorded' | 'bot' | 'head' | 'rate-limited' | 'fallback' | 'late' | 'invalid' | 'unknown' | 'inactive'

export const BUDGET_MS = 800
export const HARD_LIMIT_MS = 5_000
const SLUG = /^[a-z0-9-]{3,32}$/
const INACTIVE_PATH = '/code-inactive'

export const CANONICAL_ORIGIN = 'https://fairafric-demo.thefindeapp.com'
/** Public origins a scan may be sent to. A new public domain must be added here. */
export const ALLOWED_ORIGINS: readonly string[] = [CANONICAL_ORIGIN]
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]']

/**
 * Production: PUBLIC_BASE_URL if it is in ALLOWED_ORIGINS, otherwise CANONICAL_ORIGIN. Never the Host header.
 * Elsewhere, the request's own origin is used only for local hosts, the dev server (for phones on the same
 * network) and this deployment's own Vercel addresses. Anything else goes to CANONICAL_ORIGIN.
 */
export function redirectOrigin(requestUrl: string, siteUrl: string | undefined, env: Env): string {
  if (env.VERCEL_ENV === 'production') {
    const configured = siteUrl && URL.canParse(siteUrl) ? new URL(siteUrl).origin : ''
    return ALLOWED_ORIGINS.includes(configured) ? configured : CANONICAL_ORIGIN
  }
  const own = new URL(requestUrl)
  if (LOCAL_HOSTS.includes(own.hostname) || env.NODE_ENV === 'development') return own.origin
  const isOwnDeployment = own.protocol === 'https:' && [env.VERCEL_URL, env.VERCEL_BRANCH_URL].includes(own.host)
  return isOwnDeployment ? own.origin : CANONICAL_ORIGIN
}

/** Target path built only from stored data. The incoming query string is never used. */
export function targetPath(t: CodeTarget): string {
  const p = new URLSearchParams()
  if (t.target_type === 'collection') {
    p.set('collection', t.collection_id ?? '')
    p.set('campaign', t.campaign_id)
    p.set('market', t.market)
    return `/c/${encodeURIComponent(t.collection_id ?? '')}?${p}`
  }
  p.set('sku', t.sku_id ?? '')
  p.set('campaign', t.campaign_id)
  p.set('market', t.market)
  if (t.target_type === 'shop') p.set('intent', 'shop')
  const base = t.target_type === 'feedback' ? '/f' : '/p'
  return `${base}/${encodeURIComponent(t.sku_id ?? '')}?${p}`
}

export function createRedirectHandler(deps: RedirectDeps) {
  const env = deps.env ?? process.env
  const log = deps.log ?? ((m: string) => console.error(m))
  const budgetMs = deps.budgetMs ?? BUDGET_MS
  const hardLimitMs = deps.hardLimitMs ?? HARD_LIMIT_MS

  return async function handle(request: Request, method: 'GET' | 'HEAD', rawCode: string): Promise<Response> {
    // A scan on a pilot company's host stays on that host, also for the "code inactive" page (ADR 0015).
    const hostCompany = pilotSlugFromHost(request.headers.get('host') ?? new URL(request.url).host, pilotDomains(env))
    const origin = hostCompany ? pilotOrigin(hostCompany, request.url, env) : redirectOrigin(request.url, deps.siteUrl, env)
    const respond = (path: string, outcome: ScanOutcome, at = origin) =>
      new Response(null, {
        status: 302,
        headers: { Location: new URL(path, at).toString(), 'Cache-Control': 'no-store', 'X-Finde-Scan': outcome },
      })

    const slug = (rawCode ?? '').toLowerCase()
    if (!SLUG.test(slug)) return respond(INACTIVE_PATH, 'invalid')

    const ua = request.headers.get('user-agent')
    const bot = isBot(ua)
    let record = method === 'GET'
    let outcome: ScanOutcome
    if (method === 'HEAD') outcome = 'head'
    else if (!deps.limiter.allow(clientAddress(request.headers))) {
      record = false
      outcome = 'rate-limited'
    } else outcome = bot ? 'bot' : 'recorded'

    const input: ScanInput = {
      code: slug,
      record,
      device: deviceType(ua),
      language: language(request.headers.get('accept-language')),
      isBot: bot,
      ...scanGeo(request.headers),
    }

    const started = Date.now()
    const abort = new AbortController()
    const hardTimer = setTimeout(() => abort.abort(), hardLimitMs)
    const call = deps.recordScan(input, abort.signal).finally(() => clearTimeout(hardTimer))

    let budgetTimer: ReturnType<typeof setTimeout> | undefined
    const settled = await Promise.race([
      call.then(
        (target) => ({ kind: 'ok' as const, target }),
        (error: unknown) => ({ kind: 'error' as const, error }),
      ),
      new Promise<{ kind: 'late' }>((resolve) => {
        budgetTimer = setTimeout(() => resolve({ kind: 'late' }), budgetMs)
      }),
    ])
    clearTimeout(budgetTimer)

    const fromFallback = (why: 'fallback' | 'late'): Response => {
      const t = deps.fallback(slug)
      if (!t) return respond(INACTIVE_PATH, 'unknown')
      if (t.status !== 'active') return respond(INACTIVE_PATH, 'inactive')
      return respond(targetPath(t), why)
    }

    // Pilot codes are not in the static fallback: wait for the database (up to the hard limit) instead.
    if (settled.kind === 'late' && !deps.fallback(slug)) {
      const finished = await call.then(
        (target) => ({ kind: 'ok' as const, target }),
        (error: unknown) => ({ kind: 'error' as const, error }),
      )
      if (finished.kind === 'error') {
        log(`[r] slug=${slug} reason=error ms=${Date.now() - started}: ${errorText(finished.error)}`)
        return respond(INACTIVE_PATH, 'unknown')
      }
      return finish(finished.target)
    }

    if (settled.kind === 'late') {
      log(`[r] slug=${slug} reason=late budget_ms=${budgetMs}; write handed to after()`)
      deps.schedule(() =>
        call.then(
          () => log(`[r] slug=${slug} late write finished ms=${Date.now() - started}`),
          (e: unknown) => log(`[r] slug=${slug} late write failed ms=${Date.now() - started}: ${errorText(e)}`),
        ),
      )
      return fromFallback('late')
    }

    if (settled.kind === 'error') {
      log(`[r] slug=${slug} reason=error ms=${Date.now() - started}: ${errorText(settled.error)}`)
      return fromFallback('fallback')
    }

    return finish(settled.target)

    function finish(target: CodeTarget | null): Response {
      if (!target) return respond(INACTIVE_PATH, 'unknown')
      // A pilot code always opens its own company's subdomain, whichever host it was scanned on.
      const at = target.company_kind === 'pilot' && target.company_id ? pilotOrigin(target.company_id, request.url, env) : origin
      if (target.status !== 'active') return respond(INACTIVE_PATH, 'inactive', at)
      return respond(targetPath(target), outcome, at)
    }
  }
}

/** Short error text for logs. Database errors carry no request data, but cap the length anyway. */
function errorText(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e)
  return msg.slice(0, 200)
}
