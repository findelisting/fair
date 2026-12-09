import { after } from 'next/server'
import { hostPilotSku } from '@/lib/pilotCompany'
import { clientAddress, createLimiter } from '@/lib/rateLimit'
import { supabaseServer } from '@/lib/supabaseServer'
import { isBot } from '@/lib/ua'

// "Watch our video" in the guided scan flow (ADR 0015, addendum 2026-12-09): counts the click, then sends
// the shopper to the company's own video page. The video is never hosted or embedded here.
// Pilot hosts only, and only when the company has a video link; anything else is 404.
// Same rules as /o/<sku>: bots, HEAD requests and rate-limited requests are forwarded without counting.
// No UTM tags: video sites drop or ignore them. No cookie, no IP stored.
export const dynamic = 'force-dynamic'

const limiter = createLimiter(60, 60_000)

type Ctx = { params: Promise<{ sku: string }> }

const notFound = () => new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } })

export async function GET(request: Request, { params }: Ctx) {
  const found = await hostPilotSku((await params).sku)
  if (!found) return notFound()
  const { company, sku } = found
  if (!company.video_url || !company.flow_steps.includes('video')) return notFound()

  const count = !isBot(request.headers.get('user-agent')) && limiter.allow(clientAddress(request.headers))
  if (count) {
    after(async () => {
      const { error } = await supabaseServer().from('clicks').insert({
        sku_id: sku.id, campaign_id: sku.campaign_id, market: sku.market, target: 'video', source: 'live',
      })
      if (error) console.error(`[v] sku=${sku.id} reason=error: ${error.message.slice(0, 200)}`)
    })
  }
  return new Response(null, {
    status: 302,
    headers: {
      Location: company.video_url,
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Finde-Click': count ? 'counted' : 'skipped',
    },
  })
}
