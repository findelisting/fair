import 'server-only'
import { hashToken } from './tokenBox'
import { headers } from 'next/headers'
import { cleanFlowSteps, type FlowStep } from './companyConfig'
import { COMPANY_HEADER, pilotDomains, pilotSlugFromHost } from './pilotHost'
import type { PilotRows } from './pilotStats'
import { supabaseServer } from './supabaseServer'

// Pilot company lookups for pages (ADR 0015, step 3). Server-only: uses the service-role client.

export interface PilotCompany {
  id: string
  name: string
  website: string | null
  brand_color: string | null
  logo_path: string | null
  status: 'active' | 'inactive'
  /** Steps of the guided scan flow, in order (migration 20261209120000_pilot_flow.sql). */
  flow_steps: FlowStep[]
  video_url: string | null
  /** Public product agent switched on by Finde staff (ADR 0018, decision 10). */
  agent_enabled: boolean
}

const COLUMNS = 'id, name, website, brand_color, logo_path, status, flow_steps, video_url, agent_enabled'

const toCompany = (row: unknown): PilotCompany | null =>
  row ? { ...(row as PilotCompany), flow_steps: cleanFlowSteps((row as PilotCompany).flow_steps) } : null

/** Dashboard tokens (lib/tokenBox.ts newToken) are 24 random bytes in base64url: exactly 32 characters. */
const TOKEN = /^[A-Za-z0-9_-]{32}$/

/** The pilot company of this request's host (set by the proxy), or null on any other host. */
export async function hostCompanyId(): Promise<string | null> {
  // The proxy sets the header from the Host header. A page rendered straight after a Server Action redirect
  // does not get the proxy's request headers, so the Host header is read directly as well. Same source, same rules.
  const h = await headers()
  return h.get(COMPANY_HEADER) ?? pilotSlugFromHost(h.get('host'), pilotDomains())
}

/** The pilot company with this slug, or null. Never returns fairafric. */
export async function pilotCompany(id: string): Promise<PilotCompany | null> {
  const { data, error } = await supabaseServer()
    .from('companies').select(COLUMNS).eq('id', id).eq('kind', 'pilot').maybeSingle()
  if (error) throw new Error(`company lookup failed: ${error.message}`)
  return toCompany(data)
}

/**
 * The company a dashboard link opens: the token must be well-formed, match a pilot company's stored hash,
 * and belong to the company of the host it is opened on. Anything else is null (the page answers 404).
 */
export async function companyForDashboard(token: string): Promise<PilotCompany | null> {
  const host = await hostCompanyId()
  if (!host || !TOKEN.test(token)) return null
  const { data, error } = await supabaseServer()
    .from('companies').select(COLUMNS)
    .eq('dashboard_token_hash', hashToken(token)).eq('kind', 'pilot').maybeSingle()
  if (error) throw new Error(`dashboard lookup failed: ${error.message}`)
  const company = toCompany(data)
  return company && company.id === host ? company : null
}

export interface PilotProduct {
  id: string
  name: string
  description: string
  format: string
  image_path: string | null
}

export async function pilotProducts(company: string): Promise<PilotProduct[]> {
  const { data, error } = await supabaseServer()
    .from('skus').select('id, name, description, format, image_path')
    .eq('company_id', company).eq('status', 'active').eq('publish_status', 'published').order('id')
  if (error) throw new Error(`product lookup failed: ${error.message}`)
  return (data ?? []) as PilotProduct[]
}

export interface PilotSku {
  id: string
  name: string
  description: string
  format: string
  image_path: string | null
  link: string | null
  brand: string | null
  variant: string | null
  /** Extra photos, in order (ADR 0016). */
  gallery: string[]
  /** Extra links, in order; position is what /o/<sku>?to=<n> takes. */
  links: { label: string; url: string; position: number }[]
  campaign_id: string | null
  market: string | null
}

/** An active, published product of the host's pilot company, with its code's campaign and market and its extra
 * photos and links. Null on any other host, and for a draft (ADR 0016, decision 3). */
export async function hostPilotSku(skuId: string): Promise<{ company: PilotCompany; sku: PilotSku } | null> {
  const host = await hostCompanyId()
  if (!host || !/^[a-z0-9-]{2,60}$/.test(skuId)) return null
  const company = await pilotCompany(host)
  if (!company || company.status !== 'active') return null
  const db = supabaseServer()
  const [{ data: sku, error }, { data: code }, { data: media }] = await Promise.all([
    db.from('skus').select('id, name, description, format, image_path, link, brand, variant')
      .eq('id', skuId).eq('company_id', host).eq('status', 'active').eq('publish_status', 'published').maybeSingle(),
    db.from('codes').select('campaign_id, market').eq('sku_id', skuId).eq('company_id', host).limit(1).maybeSingle(),
    db.from('product_media').select('kind, url, label, position').eq('sku_id', skuId).eq('company_id', host).order('position'),
  ])
  if (error) throw new Error(`product lookup failed: ${error.message}`)
  if (!sku) return null
  const c = code as { campaign_id: string; market: string } | null
  const m = (media ?? []) as { kind: string; url: string; label: string | null; position: number }[]
  return {
    company,
    sku: {
      ...(sku as Omit<PilotSku, 'campaign_id' | 'market' | 'gallery' | 'links'>),
      gallery: m.filter((x) => x.kind === 'image').map((x) => x.url),
      links: m.filter((x) => x.kind === 'link').map((x) => ({ label: x.label ?? '', url: x.url, position: x.position })),
      campaign_id: c?.campaign_id ?? null, market: c?.market ?? null,
    },
  }
}

/** Most rows read per table for one dashboard. A pilot has far fewer; above this, the newest rows count. */
const DASHBOARD_ROW_LIMIT = 10_000

/** The company's own live rows for the dashboard (ADR 0015, step 6). Bot scans are left out. */
export async function pilotRows(company: string): Promise<PilotRows> {
  const db = supabaseServer()
  const newest = { ascending: false } as const
  const [products, scans, feedback, clicks, views] = await Promise.all([
    db.from('skus').select('id, name').eq('company_id', company).order('id'),
    db.from('scan_events').select('ts, sku_id, country, city, device_type')
      .eq('company_id', company).eq('source', 'live').eq('is_bot', false).order('ts', newest).limit(DASHBOARD_ROW_LIMIT),
    db.from('feedback').select('ts, sku_id, rating, free_text')
      .eq('company_id', company).eq('source', 'live').order('ts', newest).limit(DASHBOARD_ROW_LIMIT),
    db.from('clicks').select('ts, sku_id, target')
      .eq('company_id', company).eq('source', 'live').order('ts', newest).limit(DASHBOARD_ROW_LIMIT),
    db.from('page_views').select('ts, page, sku_id')
      .eq('company_id', company).eq('source', 'live').order('ts', newest).limit(DASHBOARD_ROW_LIMIT),
  ])
  for (const r of [products, scans, feedback, clicks, views]) {
    if (r.error) throw new Error(`dashboard data failed: ${r.error.message}`)
  }
  return {
    products: (products.data ?? []) as PilotRows['products'],
    scans: (scans.data ?? []) as PilotRows['scans'],
    feedback: (feedback.data ?? []) as PilotRows['feedback'],
    clicks: (clicks.data ?? []) as PilotRows['clicks'],
    views: (views.data ?? []) as PilotRows['views'],
  }
}
