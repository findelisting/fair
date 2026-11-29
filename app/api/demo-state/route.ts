import { NextResponse } from 'next/server'
import { STATE_COOKIE, STATE_MAX_AGE_S, applyAction, isStateAction, readState, signState } from '@/lib/demoState'
import { gateConfig, safeNext } from '@/lib/session'

// Demo screen state (ADR 0013, decision 2). Behind the gate (proxy.ts). Plain form POST, so it works without JavaScript.
export const dynamic = 'force-dynamic'

const noStore = { 'Cache-Control': 'no-store' }

export async function POST(request: Request) {
  const cfg = gateConfig()
  if (!cfg) return NextResponse.json({ error: 'not configured' }, { status: 503, headers: noStore })

  const form = await request.formData().catch(() => null)
  const action = form?.get('action')
  if (!isStateAction(action)) return NextResponse.json({ error: 'unknown action' }, { status: 400, headers: noStore })

  const cookie = request.headers.get('cookie') ?? ''
  const current = /(?:^|;\s*)finde_demo_state=([^;]+)/.exec(cookie)?.[1]
  const flags = applyAction(await readState(current ? decodeURIComponent(current) : null, cfg.secret), action, form?.getAll('scope') ?? [])

  const next = safeNext(String(form?.get('next') ?? ''))
  const res = NextResponse.redirect(new URL(next, request.url), { status: 303, headers: noStore })
  res.cookies.set(STATE_COOKIE, await signState(flags, cfg.secret), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: STATE_MAX_AGE_S,
  })
  return res
}
