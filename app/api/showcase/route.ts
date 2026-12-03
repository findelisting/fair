import { NextResponse } from 'next/server'
import { clientAddress, createLimiter } from '@/lib/rateLimit'
import { showcaseStats } from '@/lib/showcaseData'

// Live counters for the public /showcase page, polled every 3 s. Public on purpose:
// it returns only counts and the last few demo events, none of which identify a person.
export const dynamic = 'force-dynamic'
const limiter = createLimiter(120, 60_000)
const NO_STORE = { 'Cache-Control': 'no-store' }

export async function GET(request: Request) {
  if (!limiter.allow(clientAddress(request.headers))) {
    return NextResponse.json({ error: 'too many requests' }, { status: 429, headers: NO_STORE })
  }
  try {
    return NextResponse.json(await showcaseStats(), { headers: NO_STORE })
  } catch (e) {
    console.error(`[showcase] reason=db: ${(e instanceof Error ? e.message : String(e)).slice(0, 200)}`)
    return NextResponse.json({ error: 'data not available' }, { status: 503, headers: NO_STORE })
  }
}
