import { NextResponse, type NextRequest } from 'next/server'
import { SESSION_COOKIE, gateConfig, verifySession } from './lib/session'
import { AREA_HEADER, COMPANY_HEADER, isGatedPath, pilotDomains, pilotRoute, pilotSlugFromHost } from './lib/pilotHost'

// Runs on every page and API request (static files excluded by the matcher).
//
// Pilot hosts (<company>.<pilot domain>, ADR 0015 step 3):
// - "/" shows the company's home page (internal route /co/<company>);
// - /d/<token> (dashboard, no password: the random token is the key), /r, /p, /f, /c, /o, /v pass through;
// - everything else answers 404, so the fairafric dashboard, login and APIs never show on a pilot host.
// The proxy tells pages which company the host belongs to with the x-finde-company request header.
// An incoming copy of that header is always removed, so a visitor cannot pick a company.
//
// Any other host: the fairafric demo as before. Demo password gate (slice 4, ADR 0007 decision 1),
// failing closed: without both env variables nothing gets in. Pages go to /login; APIs answer 401.
// Public pages (/p, /c, /f, /r) set no cookie.
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl
  const requestHeaders = new Headers(request.headers)
  requestHeaders.delete(COMPANY_HEADER)
  requestHeaders.delete(AREA_HEADER)

  const slug = pilotSlugFromHost(request.headers.get('host'), pilotDomains())
  if (slug) {
    requestHeaders.set(COMPANY_HEADER, slug)
    const route = pilotRoute(pathname)
    if (route.kind === 'home') {
      return NextResponse.rewrite(new URL(`/co/${slug}`, request.url), { request: { headers: requestHeaders } })
    }
    if (route.kind === 'none') {
      // A path that never exists, so Next renders its normal 404 page with status 404.
      return NextResponse.rewrite(new URL('/co/-/not-found', request.url), { request: { headers: requestHeaders } })
    }
    const res = NextResponse.next({ request: { headers: requestHeaders } })
    if (route.dashboard) {
      // The link token must never leave in a Referer header, and the page must never be cached.
      res.headers.set('Referrer-Policy', 'no-referrer')
      res.headers.set('Cache-Control', 'private, no-store')
    }
    return res
  }

  // Pilot-only routes do not exist on the demo host.
  if (pathname.startsWith('/d/') || pathname === '/co' || pathname.startsWith('/co/')) {
    return NextResponse.rewrite(new URL('/co/-/not-found', request.url), { request: { headers: requestHeaders } })
  }

  if (pathname === '/admin' || pathname.startsWith('/admin/')) requestHeaders.set(AREA_HEADER, 'admin')

  if (!isGatedPath(pathname)) return NextResponse.next({ request: { headers: requestHeaders } })

  const cfg = gateConfig()
  const token = request.cookies.get(SESSION_COOKIE)?.value
  if (cfg && (await verifySession(token, cfg.secret))) return NextResponse.next({ request: { headers: requestHeaders } })

  if (pathname.startsWith('/api/')) {
    return NextResponse.json({ error: 'sign in required' }, { status: 401, headers: { 'Cache-Control': 'no-store' } })
  }
  const login = new URL('/login', request.url)
  login.searchParams.set('next', `${pathname}${search}`)
  return NextResponse.redirect(login, 307)
}

export const config = {
  // Everything except build assets, images and other static files in public/.
  matcher: ['/((?!_next/static|_next/image|favicon\\.ico|companies/|brand/|.*\\.(?:svg|png|jpg|jpeg|webp|ico|txt)$).*)'],
}
