import 'server-only'
import { seedPayload } from './catalog'
import { supabaseServer } from './supabaseServer'

// Live numbers for the public /showcase page (course presentation).
// Counts only live, non-bot fairafric demo rows: synthetic history and pilot companies are left out.
// Nothing here identifies a person: the tables hold no names, contacts or IP addresses.

const CODE_IDS = seedPayload.codes.map((c) => c.id)
const SKU_IDS = seedPayload.skus.map((s) => s.id)
const CODE_LABEL = new Map(seedPayload.codes.map((c) => [c.id, c.label]))
const SKU_NAME = new Map(seedPayload.skus.map((s) => [s.id, s.name]))

export interface ShowcaseEvent {
  kind: 'scan' | 'feedback'
  ts: string
  label: string
  market: string | null
  detail: string
}

export interface ShowcaseStats {
  scans: number
  feedback: number
  recent: ShowcaseEvent[]
  asOf: string
}

export async function showcaseStats(): Promise<ShowcaseStats> {
  const db = supabaseServer()
  const [scans, feedback, recentScans, recentFeedback] = await Promise.all([
    db.from('scan_events').select('id', { count: 'exact', head: true }).eq('source', 'live').eq('is_bot', false).in('code_id', CODE_IDS),
    db.from('feedback').select('id', { count: 'exact', head: true }).eq('source', 'live').in('sku_id', SKU_IDS),
    db
      .from('scan_events')
      .select('ts, code_id, market, device_type')
      .eq('source', 'live')
      .eq('is_bot', false)
      .in('code_id', CODE_IDS)
      .order('ts', { ascending: false })
      .limit(5),
    db.from('feedback').select('ts, sku_id, market, rating').eq('source', 'live').in('sku_id', SKU_IDS).order('ts', { ascending: false }).limit(5),
  ])
  const failed = [scans, feedback, recentScans, recentFeedback].find((r) => r.error)
  if (failed?.error) throw new Error(`showcase query failed: ${failed.error.message}`)

  const events: ShowcaseEvent[] = [
    ...(recentScans.data ?? []).map((r) => ({
      kind: 'scan' as const,
      ts: r.ts as string,
      label: CODE_LABEL.get(r.code_id as string) ?? (r.code_id as string),
      market: r.market as string,
      detail: r.device_type as string,
    })),
    ...(recentFeedback.data ?? []).map((r) => ({
      kind: 'feedback' as const,
      ts: r.ts as string,
      label: SKU_NAME.get(r.sku_id as string) ?? (r.sku_id as string),
      market: (r.market as string | null) ?? null,
      detail: `${r.rating as number} of 5`,
    })),
  ]
  events.sort((a, b) => b.ts.localeCompare(a.ts))

  return { scans: scans.count ?? 0, feedback: feedback.count ?? 0, recent: events.slice(0, 6), asOf: new Date().toISOString() }
}
