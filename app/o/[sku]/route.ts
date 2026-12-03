import { after } from 'next/server'
import { hostPilotSku } from '@/lib/pilotCompany'
import { clientAddress, createLimiter } from '@/lib/rateLimit'
import { supabaseServer } from '@/lib/supabaseServer'
import { isBot } from '@/lib/ua'
import { withUtm } from '@/lib/utm'

// "Visit website" on a pilot product page (ADR 0015, step 5): counts the click, then sends the shopper
// to the product's page on the company website, with UTM tags. Pilot hosts only; anything else is 404.
// Bots, HEAD requests and rate-limited requests are forwarded without counting. No cookie, no IP stored.
export const dynamic = 'force-dynamic'

const limiter = createLimiter(60, 60_000)

type Ctx = { params: Promise<{ sku: string }> }

export async function GET(request: Request, { params }: Ctx) {
  const found = await hostPilotSku((await params).sku)
  if (!found) return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } })
  const { company, sku } = found
  const link = sku.link ?? company.website
  if (!link) return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } })

  const count = !isBot(request.headers.get('user-agent')) && limiter.allow(clientAddress(request.headers))
  if (count) {
    after(async () => {
      const { error } = await supabaseServer().from('clicks').insert({
        sku_id: sku.id, campaign_id: sku.campaign_id, market: sku.market, target: 'website', source: 'live',
      })
      if (error) console.error(`[o] sku=${sku.id} reason=error: ${error.message.slice(0, 200)}`)
    })
  }
  return new Response(null, {
    status: 302,
    headers: {
      Location: withUtm(link, sku.campaign_id ?? `${company.id}-pilot`, sku.id),
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Finde-Click': count ? 'counted' : 'skipped',
    },
  })
}
