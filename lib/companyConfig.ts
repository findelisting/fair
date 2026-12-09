// Pilot company input (ADR 0015): what the admin form sends, validated, and turned into the
// payload for upsert_company(). Pure module (no fs, no server-only imports): the form, the server
// action and unit tests all use it.

export const PILOT_CAMPAIGN_DAYS = 365
export const MAX_PRODUCTS = 12

/** Subdomains a pilot company may never take. */
export const RESERVED_SLUGS = new Set([
  'fairafric', 'fairafric-demo', 'www', 'app', 'api', 'admin', 'dashboard', 'mail', 'demo', 'pilot', 'go', 'r', 'static', 'assets',
])

const SLUG = /^[a-z0-9][a-z0-9-]{1,19}$/
const PRODUCT_ID = /^[a-z0-9][a-z0-9-]{0,30}$/
const MARKET = /^[A-Z]{2}$/
const COLOR = /^#[0-9a-fA-F]{6}$/

/** Lowercase ASCII with dashes, at most `max` characters: "Café Noir & Co." -> "cafe-noir-co". */
export function slugify(text: string, max = 20): string {
  return text
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+/, '')
    .slice(0, max).replace(/^-+|-+$/g, '')
}

/** Steps a shopper is guided through after a scan, in this order. The intro and closing card always show. */
export const FLOW_STEPS = ['story', 'rate', 'video', 'shop'] as const
export type FlowStep = (typeof FLOW_STEPS)[number]
export const DEFAULT_FLOW_STEPS: FlowStep[] = [...FLOW_STEPS]

/** Known steps only, each once, in the fixed order. Anything else is dropped. */
export function cleanFlowSteps(v: unknown): FlowStep[] {
  const list = Array.isArray(v) ? v : []
  return FLOW_STEPS.filter((step) => list.includes(step))
}

export interface ProductInput {
  /** Stable once created: the QR code slug is `<company>-<id>`, so a printed code keeps working. */
  id: string
  name: string
  description: string
  format: string
  /** The product's page on the company website (https). */
  link: string
  /** Public URL of the uploaded photo, or null. */
  imageUrl: string | null
}

export interface CompanyInput {
  id: string
  name: string
  website: string
  brandColor: string | null
  logoUrl: string | null
  market: string
  active: boolean
  /** Steps of the guided scan flow (see FLOW_STEPS). */
  flowSteps: FlowStep[]
  /** The company's own video page (https), or null. Linked from the flow, never embedded. */
  videoUrl: string | null
  products: ProductInput[]
}

export type InputResult = { ok: true; company: CompanyInput } | { ok: false; problems: Record<string, string> }

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

/** An https address without credentials, or null. A bare "example.com" gets https:// added. */
export function httpsUrl(v: unknown): string | null {
  let s = str(v)
  if (!s) return null
  if (!/^[a-z]+:\/\//i.test(s)) s = `https://${s}`
  if (!URL.canParse(s)) return null
  const u = new URL(s)
  if (u.protocol !== 'https:' || u.username || u.password || !u.hostname.includes('.')) return null
  const out = u.toString()
  return out.length <= 500 ? out : null
}

/** Short product id from a name, unique among `taken`, so that `<company>-<id>` fits in 32 characters. */
export function productIdFor(name: string, company: string, taken: Set<string>): string {
  const max = Math.max(1, 31 - company.length)
  const base = slugify(name, max) || 'product'
  let id = base
  for (let n = 2; taken.has(id); n++) id = `${base.slice(0, max - String(n).length - 1).replace(/-+$/, '')}-${n}`
  return id
}

export interface RawCompany {
  slug: unknown
  name: unknown
  website: unknown
  brandColor?: unknown
  market: unknown
  active?: unknown
  logoUrl?: unknown
  flowSteps?: unknown
  videoUrl?: unknown
  products: { id?: unknown; name: unknown; description?: unknown; format?: unknown; link?: unknown; imageUrl?: unknown }[]
}

/**
 * Validates the form. Problems are keyed by field ("name", "products.0.link", ...) so the form can show
 * each one next to its field. New products get an id from their name; existing ones keep theirs.
 */
export function parseCompanyInput(raw: RawCompany): InputResult {
  const problems: Record<string, string> = {}
  const name = str(raw.name)
  if (!name || name.length > 80) problems.name = 'Enter the company name (at most 80 characters).'
  const slug = str(raw.slug) || slugify(name)
  if (!SLUG.test(slug)) problems.slug = 'Use 2-20 lowercase letters, digits or dashes.'
  else if (RESERVED_SLUGS.has(slug)) problems.slug = 'This subdomain is reserved. Pick another.'
  const website = httpsUrl(raw.website)
  if (!website) problems.website = 'Enter the website, for example https://example.com.'
  const color = str(raw.brandColor)
  const brandColor = color ? color : null
  if (brandColor && !COLOR.test(brandColor)) problems.brandColor = 'Use a colour like #1f6f4a.'
  const market = str(raw.market).toUpperCase()
  if (!MARKET.test(market)) problems.market = 'Pick a country.'
  const logoUrl = raw.logoUrl == null || raw.logoUrl === '' ? null : httpsUrl(raw.logoUrl)
  const flowSteps = raw.flowSteps === undefined ? DEFAULT_FLOW_STEPS : cleanFlowSteps(raw.flowSteps)
  const rawVideo = str(raw.videoUrl)
  const videoUrl = rawVideo ? httpsUrl(rawVideo) : null
  if (rawVideo && !videoUrl) problems.videoUrl = 'Enter an https:// address, for example a YouTube link.'

  const list = Array.isArray(raw.products) ? raw.products : []
  if (list.length === 0) problems.products = 'Add at least one product.'
  if (list.length > MAX_PRODUCTS) problems.products = `At most ${MAX_PRODUCTS} products for a pilot.`
  const taken = new Set<string>()
  for (const p of list) {
    const id = str(p.id)
    if (id) taken.add(id)
  }
  const products: ProductInput[] = list.map((p, i) => {
    const pname = str(p.name)
    if (!pname || pname.length > 80) problems[`products.${i}.name`] = 'Enter the product name (at most 80 characters).'
    let id = str(p.id)
    if (id && (!PRODUCT_ID.test(id) || slug.length + 1 + id.length > 32)) problems[`products.${i}.name`] = 'This product has a broken id. Remove it and add it again.'
    if (!id) {
      id = productIdFor(pname, slug, taken)
      taken.add(id)
    }
    const description = str(p.description)
    if (description.length > 600) problems[`products.${i}.description`] = 'At most 600 characters.'
    const format = str(p.format)
    if (format.length > 40) problems[`products.${i}.format`] = 'At most 40 characters.'
    const rawLink = str(p.link)
    const link = rawLink ? httpsUrl(rawLink) : website
    if (rawLink && !link) problems[`products.${i}.link`] = 'Enter an https:// address.'
    const imageUrl = p.imageUrl == null || p.imageUrl === '' ? null : httpsUrl(p.imageUrl)
    return { id, name: pname, description, format, link: link ?? '', imageUrl }
  })
  const seen = new Set<string>()
  products.forEach((p, i) => {
    if (seen.has(p.id)) problems[`products.${i}.name`] = 'Two products have the same id.'
    seen.add(p.id)
  })

  if (Object.keys(problems).length) return { ok: false, problems }
  return {
    ok: true,
    company: { id: slug, name, website: website!, brandColor, logoUrl, market, active: raw.active !== false, flowSteps, videoUrl, products },
  }
}

/** Database id of a pilot product and of its QR code: always prefixed with the company. */
export const skuId = (company: string, product: string) => `${company}-${product}`
export const campaignId = (company: string) => `${company}-pilot`

export interface CompanyPayload {
  company: {
    id: string; name: string; website: string; brand_color: string | null; logo_path: string | null
    status: 'active' | 'inactive'; flow_steps: FlowStep[]; video_url: string | null
    dashboard_token_hash?: string; dashboard_token_enc?: string
  }
  market: { code: string; name: string }
  campaign: { id: string; name: string; channel: 'wrapper'; starts_on: string; ends_on: string }
  skus: { id: string; name: string; variety: string; format: string; description: string; image_path: string | null; link: string }[]
  collections: never[]
  collection_skus: never[]
  codes: {
    id: string; label: string; target_type: 'product'; sku_id: string; collection_id: null; target_url: null
    campaign_id: string; market: string; status: 'active' | 'inactive'
  }[]
}

const isoDay = (d: Date) => d.toISOString().slice(0, 10)

/** Builds the payload for upsert_company(). `marketName` turns a country code into a name. */
export function toCompanyPayload(c: CompanyInput, today: Date, marketName: (code: string) => string): CompanyPayload {
  const campaign = campaignId(c.id)
  const end = new Date(today.getTime() + PILOT_CAMPAIGN_DAYS * 86_400_000)
  const status: 'active' | 'inactive' = c.active ? 'active' : 'inactive'
  return {
    company: {
      id: c.id, name: c.name, website: c.website, brand_color: c.brandColor, logo_path: c.logoUrl, status,
      flow_steps: c.flowSteps, video_url: c.videoUrl,
    },
    market: { code: c.market, name: marketName(c.market) },
    campaign: { id: campaign, name: 'Pilot on-pack code', channel: 'wrapper', starts_on: isoDay(today), ends_on: isoDay(end) },
    skus: c.products.map((p) => ({
      id: skuId(c.id, p.id), name: p.name, variety: '', format: p.format, description: p.description, image_path: p.imageUrl, link: p.link,
    })),
    collections: [],
    collection_skus: [],
    codes: c.products.map((p) => ({
      id: skuId(c.id, p.id), label: `${p.name}, on-pack`, target_type: 'product', sku_id: skuId(c.id, p.id),
      collection_id: null, target_url: null, campaign_id: campaign, market: c.market, status,
    })),
  }
}

/** The company's own address. */
export const companyOrigin = (domain: string, company: string) => `https://${company}.${domain.replace(/^\.+|\/+$/g, '')}`

/** The address a company opens its dashboard at. */
export const dashboardUrl = (domain: string, company: string, token: string) => `${companyOrigin(domain, company)}/d/${token}`
