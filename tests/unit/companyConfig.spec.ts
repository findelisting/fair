import { expect, test } from '@playwright/test'
import { DEFAULT_FLOW_STEPS, cleanFlowSteps, cleanGtin, dashboardUrl, httpsUrl, parseCompanyInput, productIdFor, slugify, toCompanyPayload, type CompanyInput, type RawCompany } from '../../lib/companyConfig'

const valid = (): RawCompany => ({
  slug: '',
  name: 'Acme Foods',
  website: 'acme.example',
  brandColor: '#112233',
  market: 'gh',
  products: [
    { name: 'Dark Bar', link: 'https://acme.example/bar', format: '100 g' },
    { name: 'Honey Jar' },
  ],
})

function ok(raw: RawCompany): CompanyInput {
  const r = parseCompanyInput(raw)
  if (!r.ok) throw new Error(JSON.stringify(r.problems))
  return r.company
}
const problems = (raw: RawCompany) => {
  const r = parseCompanyInput(raw)
  return r.ok ? {} : r.problems
}

test('CO-1: slugify keeps a short, safe subdomain', () => {
  expect(slugify('Café Noir & Co.')).toBe('cafe-noir-and-co')
  expect(slugify('  --Kumasi   Cocoa Roasters Limited Company--')).toBe('kumasi-cocoa-roaster')
  expect(slugify('!!!')).toBe('')
})

test('CO-2: https addresses: bare domains get https, http and credentials are refused', () => {
  expect(httpsUrl('acme.example')).toBe('https://acme.example/')
  expect(httpsUrl('http://acme.example')).toBeNull()
  expect(httpsUrl('https://u:p@acme.example')).toBeNull()
  expect(httpsUrl('javascript:alert(1)')).toBeNull()
  expect(httpsUrl('localhost')).toBeNull()
})

test('CO-3: defaults: subdomain from the name, market upper-cased, product ids from names, link falls back to the website', () => {
  const c = ok(valid())
  expect(c.id).toBe('acme-foods')
  expect(c.market).toBe('GH')
  expect(c.website).toBe('https://acme.example/')
  expect(c.products.map((p) => p.id)).toEqual(['dark-bar', 'honey-jar'])
  expect(c.products[1].link).toBe('https://acme.example/')
})

test('CO-4: problems are keyed by field, all at once', () => {
  const p = problems({ slug: '', name: '', website: 'http://x', market: 'Ghana', products: [{ name: '', link: 'ftp://x' }] })
  expect(Object.keys(p).sort()).toEqual(['market', 'name', 'products.0.link', 'products.0.name', 'slug', 'website'])
  expect(problems({ ...valid(), products: [] })).toHaveProperty('products')
})

test('CO-5: reserved and malformed subdomains are refused', () => {
  expect(problems({ ...valid(), slug: 'fairafric' }).slug).toContain('reserved')
  expect(problems({ ...valid(), slug: 'admin' }).slug).toContain('reserved')
  expect(problems({ ...valid(), slug: 'Acme Foods' }).slug).toBeDefined()
  expect(problems({ ...valid(), slug: 'a-very-long-subdomain-name' }).slug).toBeDefined()
})

test('CO-6: existing product ids are kept; new ones never clash with them', () => {
  const raw = valid()
  raw.products = [{ id: 'dark-bar', name: 'Renamed bar' }, { name: 'Dark Bar' }]
  const c = ok(raw)
  expect(c.products.map((p) => p.id)).toEqual(['dark-bar', 'dark-bar-2'])
})

test('CO-7: product ids always fit: <company>-<id> is at most 32 characters', () => {
  const company = 'twenty-chars-company'
  const id = productIdFor('An extremely long product name that goes on', company, new Set())
  expect(`${company}-${id}`.length).toBeLessThanOrEqual(32)
  const again = productIdFor('An extremely long product name that goes on', company, new Set([id]))
  expect(again).not.toBe(id)
  expect(`${company}-${again}`.length).toBeLessThanOrEqual(32)
})

test('CO-8: a broken stored id is refused', () => {
  const raw = valid()
  raw.products = [{ id: '../x', name: 'Bar' }]
  expect(Object.keys(problems(raw))).toContain('products.0.name')
})

test('CO-9: payload: one code per product, prefixed with the company, opening the Finde product page', () => {
  const c = ok({ ...valid(), products: [{ name: 'Dark Bar', link: 'https://acme.example/bar', imageUrl: 'https://cdn.example/x.webp' }] })
  const p = toCompanyPayload(c, new Date('2026-12-02T10:00:00Z'), () => 'Ghana')
  expect(p.campaign).toMatchObject({ id: 'acme-foods-pilot', starts_on: '2026-12-02', ends_on: '2027-12-02' })
  expect(p.skus).toEqual([expect.objectContaining({ id: 'acme-foods-dark-bar', image_path: 'https://cdn.example/x.webp', link: 'https://acme.example/bar' })])
  expect(p.codes).toEqual([expect.objectContaining({ id: 'acme-foods-dark-bar', target_type: 'product', sku_id: 'acme-foods-dark-bar', market: 'GH', status: 'active' })])
  expect(p.company).not.toHaveProperty('dashboard_token_hash')
})

test('CO-10: dashboard link', () => {
  expect(dashboardUrl('thefinde.com', 'acme', 'tok')).toBe('https://acme.thefinde.com/d/tok')
})

test('CO-11: scan flow steps: known steps only, fixed order; default when the form sends none', () => {
  expect(ok(valid()).flowSteps).toEqual(DEFAULT_FLOW_STEPS)
  expect(ok({ ...valid(), flowSteps: ['shop', 'rate', 'rate', 'hack'] }).flowSteps).toEqual(['rate', 'shop'])
  expect(ok({ ...valid(), flowSteps: [] }).flowSteps).toEqual([])
  expect(cleanFlowSteps('rate')).toEqual([])
})

test('CO-12: video link must be https; empty means no video', () => {
  expect(ok(valid()).videoUrl).toBeNull()
  expect(ok({ ...valid(), videoUrl: 'youtube.com/watch?v=abc' }).videoUrl).toBe('https://youtube.com/watch?v=abc')
  expect(problems({ ...valid(), videoUrl: 'http://youtube.com/x' })).toHaveProperty('videoUrl')
  expect(problems({ ...valid(), videoUrl: 'javascript:alert(1)' })).toHaveProperty('videoUrl')
  const p = toCompanyPayload(ok({ ...valid(), flowSteps: ['rate'], videoUrl: 'https://vimeo.com/1' }), new Date('2026-12-02T10:00:00Z'), () => 'Ghana')
  expect(p.company).toMatchObject({ flow_steps: ['rate'], video_url: 'https://vimeo.com/1' })
})

// Platform slice 2b (ADR 0016): product identity, draft or published, extra photos and links.

test('CO-13: GTIN: 8, 12, 13 or 14 digits with a valid GS1 check digit; spaces ignored', () => {
  expect(cleanGtin('4006381333931')).toBe('4006381333931')
  expect(cleanGtin('4006 3813 3393 1')).toBe('4006381333931')
  expect(cleanGtin('96385074')).toBe('96385074')
  expect(cleanGtin('036000291452')).toBe('036000291452')
  expect(cleanGtin('10614141000415')).toBe('10614141000415')
  expect(cleanGtin('4006381333932')).toBeNull()
  expect(cleanGtin('123456789')).toBeNull()
  expect(cleanGtin('40063813339a1')).toBeNull()
  expect(problems({ ...valid(), products: [{ name: 'Bar', gtin: '4006381333932' }] })).toHaveProperty(['products.0.gtin'])
  expect(problems({ ...valid(), products: [{ name: 'Bar', gtin: '4006381333931' }, { name: 'Jar', gtin: '4006381333931' }] }))
    .toHaveProperty(['products.1.gtin'], 'Two products have the same GTIN.')
})

test('CO-14: brand, variant, category: trimmed, optional, length-limited; products are published unless switched off', () => {
  const c = ok({ ...valid(), products: [{ name: 'Bar', brand: ' Acme ', variant: '70% dark', category: 'Chocolate bar' }, { name: 'Jar', published: false }] })
  expect(c.products[0]).toMatchObject({ brand: 'Acme', variant: '70% dark', category: 'Chocolate bar', gtin: '', published: true, gallery: [], links: [] })
  expect(c.products[1]).toMatchObject({ brand: '', published: false })
  const p = problems({ ...valid(), products: [{ name: 'Bar', brand: 'b'.repeat(81), variant: 'v'.repeat(41), category: 'c'.repeat(41) }] })
  expect(Object.keys(p).sort()).toEqual(['products.0.brand', 'products.0.category', 'products.0.variant'])
})

test('CO-15: extra photos and links: at most 4 each, https only, every link needs a label', () => {
  const img = (n: number) => `https://cdn.example/${n}.webp`
  const c = ok({ ...valid(), products: [{ name: 'Bar', gallery: [img(1), img(2)], links: [{ label: ' Recipes ', url: 'acme.example/recipes' }] }] })
  expect(c.products[0].gallery).toEqual([img(1), img(2)])
  expect(c.products[0].links).toEqual([{ label: 'Recipes', url: 'https://acme.example/recipes' }])
  expect(problems({ ...valid(), products: [{ name: 'Bar', gallery: [1, 2, 3, 4, 5].map(img) }] })).toHaveProperty(['products.0.gallery'])
  const five = [1, 2, 3, 4, 5].map((n) => ({ label: `L${n}`, url: `https://acme.example/${n}` }))
  expect(problems({ ...valid(), products: [{ name: 'Bar', links: five }] })).toHaveProperty(['products.0.links'])
  const bad = problems({ ...valid(), products: [{ name: 'Bar', links: [{ label: '', url: 'http://acme.example' }] }] })
  expect(bad).toHaveProperty(['products.0.links.0.label'])
  expect(bad).toHaveProperty(['products.0.links.0.url'])
})

test('CO-16: payload: a draft product keeps its code off; media rows in order, per product', () => {
  const c = ok({
    ...valid(),
    products: [
      { name: 'Dark Bar', gtin: '4006381333931', variant: '70%', gallery: ['https://cdn.example/a.webp', 'https://cdn.example/b.webp'], links: [{ label: 'Recipes', url: 'https://acme.example/r' }] },
      { name: 'Honey Jar', published: false },
    ],
  })
  const p = toCompanyPayload(c, new Date('2026-12-19T10:00:00Z'), () => 'Ghana')
  expect(p.skus[0]).toMatchObject({ gtin: '4006381333931', variant: '70%', publish_status: 'published' })
  expect(p.skus[1]).toMatchObject({ publish_status: 'draft' })
  expect(p.codes.map((x) => x.status)).toEqual(['active', 'inactive'])
  expect(p.media).toEqual([
    { sku_id: 'acme-foods-dark-bar', kind: 'image', url: 'https://cdn.example/a.webp', label: null, position: 0 },
    { sku_id: 'acme-foods-dark-bar', kind: 'image', url: 'https://cdn.example/b.webp', label: null, position: 1 },
    { sku_id: 'acme-foods-dark-bar', kind: 'link', url: 'https://acme.example/r', label: 'Recipes', position: 0 },
  ])
  const paused = toCompanyPayload({ ...c, active: false }, new Date('2026-12-19T10:00:00Z'), () => 'Ghana')
  expect(paused.codes.map((x) => x.status)).toEqual(['inactive', 'inactive'])
})
