import { hostPilotSku } from '@/lib/pilotCompany'
import { cleanQuestion } from '@/lib/productAgent/core'
import { askProduct } from '@/lib/productAgent/runtime'
import { clientAddress, createLimiter } from '@/lib/rateLimit'

// Public product agent (ADR 0018). Company hosts only: the company comes from the host (proxy header),
// the body carries { sku, question } and nothing else. No account, no cookie, no IP stored.
export const dynamic = 'force-dynamic'

// 10 questions a minute per address. The e2e server raises it (AGENT_RATE_PER_MIN) because all its requests share one address.
const perMinute = Math.min(Math.max(Number(process.env.AGENT_RATE_PER_MIN) || 10, 1), process.env.VERCEL_ENV === 'production' ? 10 : 1000)
const limiter = createLimiter(perMinute, 60_000)
const headers = { 'Cache-Control': 'no-store' }
const json = (body: unknown, status = 200) => Response.json(body, { status, headers })

export async function POST(request: Request) {
  if (!request.headers.get('content-type')?.startsWith('application/json')) return json({ error: 'json only' }, 415)
  const text = await request.text()
  if (text.length > 2_000) return json({ error: 'too large' }, 413)
  let body: { sku?: unknown; question?: unknown }
  try {
    body = JSON.parse(text)
  } catch {
    return json({ error: 'bad json' }, 400)
  }

  // Limit first: it is cheap, and it also slows anyone probing for product ids.
  if (!limiter.allow(clientAddress(request.headers))) return json({ error: 'Too many questions. Please wait a minute.' }, 429)
  const found = typeof body.sku === 'string' ? await hostPilotSku(body.sku) : null
  if (!found || !found.company.agent_enabled) return json({ error: 'not found' }, 404)
  const question = cleanQuestion(body.question)
  if (!question) return json({ error: 'Ask a question of 1 to 300 characters.' }, 400)

  const { company, sku } = found
  const reply = await askProduct({ company: company.id, sku: sku.id, name: sku.name, brand: sku.brand || company.name }, question)
  return json(reply)
}
