import { METRIC_SCOPE, checkChatText, parseQuestion, unknownReply } from '@/lib/agentChat'
import { blockedText, missingScopes, stateFromCookieHeader } from '@/lib/agentAccess'
import { getChatAnswer } from '@/lib/agentChatData'
import { clientAddress, createLimiter } from '@/lib/rateLimit'
import { gateConfig } from '@/lib/session'

// Guided chat API (ADR 0014, decision 5): POST /api/agent/chat with JSON { text }.
// Behind the demo password gate (proxy.ts). The typed text is never stored and never logged:
// logs carry only the matched metric and a reason.
export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store' }
const limiter = createLimiter(60, 60_000)

export async function POST(request: Request) {
  if (!limiter.allow(clientAddress(request.headers))) {
    return Response.json({ error: 'too many questions, wait a minute' }, { status: 429, headers: NO_STORE })
  }
  if (!(request.headers.get('content-type') ?? '').toLowerCase().startsWith('application/json')) {
    return Response.json({ error: 'send JSON' }, { status: 415, headers: NO_STORE })
  }
  const body = (await request.json().catch(() => null)) as { text?: unknown } | null
  const check = checkChatText(body?.text)
  if (!check.ok) return Response.json({ error: check.error }, { status: 400, headers: NO_STORE })

  const intent = parseQuestion(check.text)
  if (!intent) return Response.json(unknownReply(), { headers: NO_STORE })

  const state = await stateFromCookieHeader(request.headers.get('cookie'), gateConfig()?.secret)
  const missing = missingScopes(METRIC_SCOPE[intent.metric], state)
  if (missing) {
    return Response.json({ kind: 'blocked', needs: missing.needs, reason: missing.reason, text: blockedText(missing) }, { status: 403, headers: NO_STORE })
  }

  try {
    return Response.json(await getChatAnswer(intent), { headers: NO_STORE })
  } catch (e) {
    console.error(`[agent-chat] metric=${intent.metric} reason=error: ${(e instanceof Error ? e.message : String(e)).slice(0, 200)}`)
    return Response.json({ error: 'answer unavailable' }, { status: 503, headers: NO_STORE })
  }
}
