import { isQuestionId } from '@/lib/agent'
import { QUESTION_SCOPE, blockedText, missingScopes, stateFromCookieHeader } from '@/lib/agentAccess'
import { getAnswer } from '@/lib/agentData'
import { gateConfig } from '@/lib/session'

// Product agent API (ADR 0006): GET /api/agent?q=<question id>.
// Behind the demo password gate (proxy.ts, ADR 0007). Answers only within the scopes the client allowed (ADR 0014).
export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store' }

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams.get('q')
  if (!isQuestionId(q)) return Response.json({ error: 'unknown question' }, { status: 400, headers: NO_STORE })
  const state = await stateFromCookieHeader(request.headers.get('cookie'), gateConfig()?.secret)
  const missing = missingScopes([QUESTION_SCOPE[q]], state)
  if (missing) {
    return Response.json({ kind: 'blocked', needs: missing.needs, reason: missing.reason, text: blockedText(missing) }, { status: 403, headers: NO_STORE })
  }
  try {
    return Response.json(await getAnswer(q), { headers: NO_STORE })
  } catch (e) {
    console.error(`[agent] q=${q} reason=error: ${(e instanceof Error ? e.message : String(e)).slice(0, 200)}`)
    return Response.json({ error: 'answer unavailable' }, { status: 503, headers: NO_STORE })
  }
}
