import 'server-only'
import { supabaseServer } from '../supabaseServer'
import { buildMessages, evidenceGate, fallback, usageMonth, verifyOutput, type AgentReply, type Retrieved } from './core'
import { provider as configuredProvider, type Provider } from './provider'

// Shared runtime of the public product agent (ADR 0018). One request: retrieve -> gate -> reserve -> generate -> verify.
// Every failure ends in the honest fallback; nothing here ever produces an answer the records do not support.

export interface AgentProduct { company: string; sku: string; name: string; brand: string }

export async function askProduct(product: AgentProduct, question: string, getProvider: () => Provider | null = configuredProvider): Promise<AgentReply> {
  const db = supabaseServer()
  const { data, error } = await db.rpc('agent_retrieve', { p_company: product.company, p_sku: product.sku, p_question: question, p_limit: 8 })
  if (error) {
    console.error(`[ask] sku=${product.sku} reason=retrieve-error: ${error.message.slice(0, 200)}`)
    return fallback('provider-error')
  }
  const retrieved: Retrieved[] = ((data ?? []) as Retrieved[]).map((r) => ({ ...r, coverage: Number(r.coverage) }))
  const gate = evidenceGate(question, retrieved)
  if (!gate.ok) return fallback(gate.reason)

  const llm = getProvider()
  if (!llm) return fallback('no-provider')

  const month = usageMonth()
  const { data: reserved, error: capError } = await db.rpc('ai_reserve', { p_company: product.company, p_month: month })
  if (capError) {
    console.error(`[ask] sku=${product.sku} reason=cap-error: ${capError.message.slice(0, 200)}`)
    return fallback('provider-error')
  }
  if (reserved !== true) return fallback('cap')

  try {
    const out = await llm(buildMessages({ name: product.name, brand: product.brand }, question, gate.records))
    const { error: tokError } = await db.rpc('ai_add_tokens', { p_company: product.company, p_month: month, p_in: out.tokensIn, p_out: out.tokensOut })
    if (tokError) console.error(`[ask] sku=${product.sku} reason=usage-error: ${tokError.message.slice(0, 200)}`)
    return verifyOutput(out.text, gate.records)
  } catch (e) {
    console.error(`[ask] sku=${product.sku} reason=provider-error: ${String((e as Error).message).slice(0, 200)}`)
    return fallback('provider-error')
  }
}
