import 'server-only'
import { buildChatAnswer, type ChatAnswer, type ChatIntent, type ChatRow } from './agentChat'
import { competitors } from './insights'
import { supabaseServer } from './supabaseServer'

// Database side of the guided chat (ADR 0014, decision 4): one read-only function call per question.

const TIMEOUT_MS = 8_000

export async function getChatAnswer(intent: ChatIntent, now: Date = new Date()): Promise<ChatAnswer> {
  if (intent.metric === 'help') return buildChatAnswer(intent, [], now)
  if (intent.metric === 'prices') return buildChatAnswer(intent, [], now, competitors.filter((p) => p.comparesTo === 'dark-92'))

  const { data, error } = await supabaseServer()
    .rpc('agent_chat_counts', {
      p_metric: intent.metric,
      p_group: intent.group,
      p_sku: intent.sku,
      p_market: intent.market,
      p_campaign: intent.campaign,
      p_page: intent.page,
      p_days: intent.days,
    })
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS))
  if (error) throw new Error(`agent_chat_counts failed: ${error.code ?? ''} ${error.message}`.trim())
  const rows: ChatRow[] = ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    key: String(r.key),
    label: String(r.label),
    total: Number(r.total),
    live: Number(r.live),
    synthetic: Number(r.synthetic),
    amount: Number(r.amount),
    first_ts: (r.first_ts as string | null) ?? null,
    last_ts: (r.last_ts as string | null) ?? null,
  }))
  return buildChatAnswer(intent, rows, now)
}
