import 'server-only'
import { randomUUID } from 'node:crypto'
import { cleanFlowSteps, companyOrigin, parseCompanyInput, type FlowStep, skuId, toCompanyPayload, type RawCompany } from './companyConfig'
import { primaryPilotDomain } from './pilotHost'
import { supabaseServer } from './supabaseServer'
import { hashToken, newToken, openToken, sealToken } from './tokenBox'
import { addDomain, removeDomain } from './vercelDomains'
import { usageMonth } from './productAgent/core'

// Data layer for the admin pages (ADR 0015, step 4). Every caller is behind the demo password.

export const BUCKET = 'pilot-images'
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024

/** The domain company subdomains live on: the first entry of PILOT_DOMAINS, default thefinde.com. */
export const primaryDomain = (): string => primaryPilotDomain()

export const companyHost = (slug: string) => `${slug}.${primaryDomain()}`

export interface AdminCompanyRow {
  id: string
  name: string
  status: 'active' | 'inactive'
  created_at: string
  products: number
  scans: number
}

export async function listCompanies(): Promise<AdminCompanyRow[]> {
  const db = supabaseServer()
  const { data, error } = await db.from('companies')
    .select('id, name, status, created_at').eq('kind', 'pilot').order('created_at', { ascending: false })
  if (error) throw new Error(`companies: ${error.message}`)
  return Promise.all((data ?? []).map(async (c) => {
    const [p, s] = await Promise.all([
      db.from('skus').select('id', { count: 'exact', head: true }).eq('company_id', c.id).eq('status', 'active'),
      db.from('scan_events').select('id', { count: 'exact', head: true }).eq('company_id', c.id).eq('is_bot', false),
    ])
    return { ...(c as Omit<AdminCompanyRow, 'products' | 'scans'>), products: p.count ?? 0, scans: s.count ?? 0 }
  }))
}

export interface AdminProduct {
  /** Short id, without the company prefix. */
  id: string
  code: string
  name: string
  description: string
  format: string
  link: string
  imageUrl: string | null
  brand: string
  variant: string
  category: string
  gtin: string
  published: boolean
  gallery: string[]
  links: { label: string; url: string }[]
}

export interface AdminCompany {
  id: string
  name: string
  website: string
  brandColor: string | null
  logoUrl: string | null
  market: string
  status: 'active' | 'inactive'
  flowSteps: FlowStep[]
  videoUrl: string | null
  dashboardLink: string | null
  /** Public product agent (ADR 0018). */
  agent: { enabled: boolean; cap: number; callsThisMonth: number; tokensThisMonth: number }
  products: AdminProduct[]
}

export async function loadCompany(slug: string): Promise<AdminCompany | null> {
  const db = supabaseServer()
  const { data: c, error } = await db.from('companies')
    .select('id, name, website, brand_color, logo_path, status, flow_steps, video_url, dashboard_token_enc, agent_enabled, ai_monthly_cap').eq('id', slug).eq('kind', 'pilot').maybeSingle()
  if (error) throw new Error(`company: ${error.message}`)
  if (!c) return null
  const [{ data: skus }, { data: code }, { data: media }, { data: usage }] = await Promise.all([
    db.from('skus').select('id, name, description, format, link, image_path, brand, variant, category, gtin, publish_status')
      .eq('company_id', slug).eq('status', 'active').order('id'),
    db.from('codes').select('market').eq('company_id', slug).limit(1).maybeSingle(),
    db.from('product_media').select('sku_id, kind, url, label, position').eq('company_id', slug).order('position'),
    db.from('ai_usage').select('calls, tokens_in, tokens_out').eq('company_id', slug).eq('month', usageMonth()).maybeSingle(),
  ])
  const mediaOf = (sku: string, kind: 'image' | 'link') => (media ?? []).filter((m) => m.sku_id === sku && m.kind === kind)
  const token = openToken(c.dashboard_token_enc)
  return {
    id: c.id, name: c.name, website: c.website ?? '', brandColor: c.brand_color, logoUrl: c.logo_path,
    market: (code as { market: string } | null)?.market ?? 'GH', status: c.status,
    flowSteps: cleanFlowSteps(c.flow_steps), videoUrl: c.video_url ?? null,
    dashboardLink: token ? `${companyOrigin(primaryDomain(), slug)}/d/${token}` : null,
    agent: {
      enabled: !!c.agent_enabled, cap: c.ai_monthly_cap ?? 0, callsThisMonth: usage?.calls ?? 0,
      tokensThisMonth: Number(usage?.tokens_in ?? 0) + Number(usage?.tokens_out ?? 0),
    },
    products: (skus ?? []).map((s) => ({
      id: s.id.slice(slug.length + 1), code: s.id, name: s.name, description: s.description ?? '', format: s.format ?? '',
      link: s.link ?? c.website ?? '', imageUrl: s.image_path,
      brand: s.brand ?? '', variant: s.variant ?? '', category: s.category ?? '', gtin: s.gtin ?? '',
      published: s.publish_status !== 'draft',
      gallery: mediaOf(s.id, 'image').map((m) => m.url),
      links: mediaOf(s.id, 'link').map((m) => ({ label: m.label ?? '', url: m.url })),
    })),
  }
}

/** JPEG, PNG or WebP, judged by the file's first bytes (never by its name or the browser's claim). */
export function imageType(bytes: Uint8Array): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  const at = (i: number, ...b: number[]) => b.every((v, k) => bytes[i + k] === v)
  if (at(0, 0xff, 0xd8, 0xff)) return 'image/jpeg'
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png'
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return 'image/webp'
  return null
}

const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' } as const

async function upload(slug: string, file: File): Promise<string | { problem: string }> {
  if (file.size > MAX_IMAGE_BYTES) return { problem: 'This image is larger than 2 MB.' }
  const bytes = new Uint8Array(await file.arrayBuffer())
  const type = imageType(bytes)
  if (!type) return { problem: 'Use a JPEG, PNG or WebP image.' }
  const path = `${slug}/${randomUUID()}.${EXT[type]}`
  const storage = supabaseServer().storage.from(BUCKET)
  const { error } = await storage.upload(path, bytes, { contentType: type, upsert: false, cacheControl: '31536000' })
  if (error) return { problem: `Upload failed: ${error.message}` }
  return storage.getPublicUrl(path).data.publicUrl
}

const fileOf = (v: FormDataEntryValue | null) => (v instanceof File && v.size > 0 ? v : null)

export type UploadResult = { ok: true; url: string } | { ok: false; problem: string }

/**
 * Stores one photo for the admin form (ADR 0016, decision 7): one photo per request, so a save never
 * passes the host's request size limit. Form fields: slug, mode ("new" or "edit"), file.
 * A new company's photos are only taken while its subdomain is still free.
 */
export async function uploadImage(form: FormData): Promise<UploadResult> {
  const slug = String(form.get('slug') ?? '')
  if (!/^[a-z0-9][a-z0-9-]{1,19}$/.test(slug)) return { ok: false, problem: 'Fix the subdomain first.' }
  const file = fileOf(form.get('file'))
  if (!file) return { ok: false, problem: 'No image was sent.' }
  const { data: existing, error } = await supabaseServer().from('companies').select('kind').eq('id', slug).maybeSingle()
  if (error) return { ok: false, problem: `Database error: ${error.message}` }
  if (form.get('mode') === 'edit' ? existing?.kind !== 'pilot' : existing) {
    return { ok: false, problem: form.get('mode') === 'edit' ? 'This company no longer exists.' : 'This subdomain is taken. Pick another.' }
  }
  const r = await upload(slug, file)
  return typeof r === 'string' ? { ok: true, url: r } : { ok: false, problem: r.problem }
}

export type SaveResult = { ok: true; slug: string } | { ok: false; problems: Record<string, string> }

/**
 * Creates (mode "new") or updates (mode "edit") a pilot company from the admin form.
 * The form sends its text fields as JSON in "data". Photos were uploaded before, one by one (uploadImage),
 * and arrive here as URLs in the company's own folder.
 */
export async function saveCompany(form: FormData): Promise<SaveResult> {
  let raw: RawCompany & { mode?: string; original?: string }
  try {
    raw = JSON.parse(String(form.get('data') ?? ''))
  } catch {
    return { ok: false, problems: { form: 'The form could not be read. Reload the page and try again.' } }
  }
  const editing = raw.mode === 'edit'
  if (editing) raw.slug = raw.original
  const parsed = parseCompanyInput(raw)
  if (!parsed.ok) return parsed
  const company = parsed.company
  const db = supabaseServer()

  // Image addresses kept from the form must be this company's own uploads.
  const own = `${process.env.SUPABASE_URL?.replace(/\/+$/, '')}/storage/v1/object/public/${BUCKET}/${company.id}/`
  const foreign = (u: string | null) => u !== null && !u.startsWith(own)
  if (foreign(company.logoUrl)) company.logoUrl = null
  for (const p of company.products) {
    if (foreign(p.imageUrl)) p.imageUrl = null
    p.gallery = p.gallery.filter((u) => !foreign(u))
  }

  const { data: existing, error: readError } = await db.from('companies').select('id, kind').eq('id', company.id).maybeSingle()
  if (readError) return { ok: false, problems: { form: `Database error: ${readError.message}` } }
  if (!editing && existing) return { ok: false, problems: { slug: 'This subdomain is taken. Pick another.' } }
  if (editing && (!existing || existing.kind !== 'pilot')) return { ok: false, problems: { form: 'This company no longer exists.' } }

  // A GTIN must be unique within the company, products removed from the form included (they keep their row).
  const gtins = company.products.filter((p) => p.gtin).map((p) => p.gtin)
  if (gtins.length) {
    const ours = new Set(company.products.map((p) => skuId(company.id, p.id)))
    const { data: taken } = await db.from('skus').select('id, gtin').eq('company_id', company.id).in('gtin', gtins)
    const clash = (taken ?? []).filter((t) => !ours.has(t.id)).map((t) => t.gtin)
    const problems: Record<string, string> = {}
    company.products.forEach((p, i) => {
      if (p.gtin && clash.includes(p.gtin)) problems[`products.${i}.gtin`] = 'A removed product of this company still has this GTIN.'
    })
    if (Object.keys(problems).length) return { ok: false, problems }
  }

  const regions = new Intl.DisplayNames(['en'], { type: 'region' })
  const payload = toCompanyPayload(company, new Date(), (code) => regions.of(code) ?? code)
  if (!editing) {
    const token = newToken()
    payload.company.dashboard_token_hash = hashToken(token)
    payload.company.dashboard_token_enc = sealToken(token)
  }
  const { error } = await db.rpc('upsert_company', { payload })
  if (error) return { ok: false, problems: { form: `Could not save: ${error.message}` } }

  if (!editing) await addDomain(companyHost(company.id))
  await removeUnusedImages(company.id)
  return { ok: true, slug: company.id }
}

/** A new dashboard link. The old one stops working at once. */
export async function renewDashboardLink(slug: string): Promise<void> {
  const token = newToken()
  const { error } = await supabaseServer().from('companies')
    .update({ dashboard_token_hash: hashToken(token), dashboard_token_enc: sealToken(token) })
    .eq('id', slug).eq('kind', 'pilot')
  if (error) throw new Error(`new link: ${error.message}`)
}

/** Switches the public product agent on or off (ADR 0018, decision 10). */
export async function setAgent(slug: string, enabled: boolean): Promise<void> {
  const { error } = await supabaseServer().from('companies').update({ agent_enabled: enabled }).eq('id', slug).eq('kind', 'pilot')
  if (error) throw new Error(`agent: ${error.message}`)
}

/** Pauses or resumes a pilot: its codes then show "code inactive" and record nothing. */
export async function setActive(slug: string, active: boolean): Promise<void> {
  const db = supabaseServer()
  const status = active ? 'active' : 'inactive'
  const { error } = await db.from('companies').update({ status }).eq('id', slug).eq('kind', 'pilot')
  if (error) throw new Error(`status: ${error.message}`)
  // Draft products keep their code off (ADR 0016, decision 3).
  const { data: skus } = await db.from('skus').select('id').eq('company_id', slug).eq('status', 'active').eq('publish_status', 'published')
  const live = (skus ?? []).map((s) => s.id)
  const { error: codeError } = await db.from('codes').update({ status }).eq('company_id', slug).in('id', live.length ? live : ['-'])
  if (codeError) throw new Error(`codes: ${codeError.message}`)
}

/** Removes the company, everything it collected, its photos and its subdomain. */
export async function deleteCompany(slug: string): Promise<void> {
  const { error } = await supabaseServer().rpc('delete_company', { p_company: slug })
  if (error) throw new Error(`delete: ${error.message}`)
  await removeUnusedImages(slug)
  await removeDomain(companyHost(slug))
}

/** Deletes photos in the company's folder that no product and no logo use any more. */
async function removeUnusedImages(slug: string): Promise<void> {
  const db = supabaseServer()
  const storage = db.storage.from(BUCKET)
  const { data: files } = await storage.list(slug, { limit: 200 })
  if (!files?.length) return
  const [{ data: skus }, { data: co }, { data: media }] = await Promise.all([
    db.from('skus').select('image_path').eq('company_id', slug).eq('status', 'active'),
    db.from('companies').select('logo_path').eq('id', slug).maybeSingle(),
    db.from('product_media').select('url').eq('company_id', slug).eq('kind', 'image'),
  ])
  const used = new Set(
    [...(skus ?? []).map((s) => s.image_path), ...(media ?? []).map((m) => m.url), co?.logo_path]
      .filter(Boolean).map((u) => String(u).split('/').pop()),
  )
  const unused = files.filter((f) => !used.has(f.name)).map((f) => `${slug}/${f.name}`)
  if (unused.length) await storage.remove(unused)
}

export { skuId }
