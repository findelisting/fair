import { after } from 'next/server'
import { hostPilotSku } from '@/lib/pilotCompany'
import { clientAddress, createLimiter } from '@/lib/rateLimit'
import { supabaseServer } from '@/lib/supabaseServer'
import { isBot } from '@/lib/ua'

// "Watch our video" in the guided scan flow (ADR 0015, addendum 2026-12-09).
// GET: counts the click, then sends the shopper to the company's own video page (links that cannot play in the page).
// POST: counts a play of a YouTube or Vimeo video inside the page and answers 204. The video is never hosted here.
// Pilot hosts only, and only when the company has a video link; anything else is 404.
// Same rules as /o/<sku>: bots, HEAD requests and rate-limited requests are forwarded without counting.
// No UTM tags: video sites drop or ignore them. No cookie, no IP stored.
export const dynamic = 'force-dynamic'

const limiter = createLimiter(60, 60_000)

type Ctx = { params: Promise<{ sku: string }> }

const notFound = () => new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } })

async function videoOf(ctx: Ctx) {
  const found = await hostPilotSku((await ctx.params).sku)
  if (!found || !found.company.video_url || !found.company.flow_steps.includes('video')) return null
  return found
}

/** Counts one video click after the response, unless the request is a bot or rate-limited. */
function count(request: Request, sku: { id: string; campaign_id: string | null; market: string | null }): boolean {
  const ok = !isBot(request.headers.get('user-agent')) && limiter.allow(clientAddress(request.headers))
  if (ok) {
    after(async () => {
      const { error } = await supabaseServer().from('clicks').insert({
        sku_id: sku.id, campaign_id: sku.campaign_id, market: sku.market, target: 'video', source: 'live',
      })
      if (error) console.error(`[v] sku=${sku.id} reason=error: ${error.message.slice(0, 200)}`)
    })
  }
  return ok
}

export async function POST(request: Request, ctx: Ctx) {
  // Same-origin only: the scan flow's own fetch. Stops other sites from inflating the count.
  const origin = request.headers.get('origin')
  if (!origin || !URL.canParse(origin) || new URL(origin).host !== request.headers.get('host')) {
    return new Response(null, { status: 403, headers: { 'Cache-Control': 'no-store' } })
  }
  const found = await videoOf(ctx)
  if (!found) return notFound()
  const counted = count(request, found.sku)
  return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store', 'X-Finde-Click': counted ? 'counted' : 'skipped' } })
}

export async function GET(request: Request, ctx: Ctx) {
  const found = await videoOf(ctx)
  if (!found) return notFound()
  const { company, sku } = found
  const counted = count(request, sku)
  return new Response(null, {
    status: 302,
    headers: {
      Location: company.video_url!,
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Finde-Click': counted ? 'counted' : 'skipped',
    },
  })
}
