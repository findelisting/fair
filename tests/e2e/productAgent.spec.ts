// Public product agent, end to end (ADR 0018, spec platform-3a). Needs the test server's AGENT_PROVIDER=fake
// (playwright.config.ts). Two throwaway pilot companies; everything they collect is removed afterwards.
import { expect, test, type APIRequestContext } from '@playwright/test'
import { testDb } from './support/db'

const A = 'zz-e2e-agent-a'
const B = 'zz-e2e-agent-b'
const port = new URL(process.env.E2E_BASE_URL ?? 'http://localhost:3100').port || '80'
const host = (slug: string) => ({ host: `${slug}.localhost:${port}` })

const ids: Record<string, string> = {}

async function removeAll() {
  const db = testDb()
  for (const co of [A, B]) {
    const { data } = await db.from('companies').select('id').eq('id', co).maybeSingle()
    if (data) {
      const { error } = await db.rpc('delete_company', { p_company: co })
      if (error) throw new Error(`cleanup ${co}: ${error.message}`)
    }
  }
}

function company(co: string, skus: { id: string; status: 'draft' | 'published' }[]) {
  return {
    company: { id: co, name: `E2E ${co}`, website: 'https://e2e.example', brand_color: '#123456', logo_path: null, status: 'active' },
    market: { code: 'GH', name: 'Ghana' },
    campaign: { id: `${co}-pilot`, name: 'Pilot on-pack code', channel: 'wrapper', starts_on: '2026-12-01', ends_on: '2027-12-01' },
    skus: skus.map((s) => ({ id: `${co}-${s.id}`, name: `Bar ${s.id}`, variety: '', format: '', description: '', publish_status: s.status })),
    media: [], collections: [], collection_skus: [],
    codes: skus.map((s) => ({
      id: `${co}-${s.id}`, label: s.id, target_type: 'product', sku_id: `${co}-${s.id}`, collection_id: null, target_url: null,
      campaign_id: `${co}-pilot`, market: 'GH', status: s.status === 'draft' ? 'inactive' : 'active',
    })),
  }
}

async function knowledge(key: string, co: string, sku: string, data: Record<string, unknown>, id: string | null = null, version = 0) {
  const { data: rid, error } = await testDb().rpc('save_knowledge', {
    p_company: co, p_id: id, p_version: version, p_products: [`${co}-${sku}`],
    p_data: { category: '', source: 'E2E label', note: '', show_as_faq: false, ...data },
  })
  if (error) throw new Error(`knowledge ${key}: ${error.message}`)
  ids[key] = rid as string
}

const faq = (title: string, body: string, extra: Record<string, unknown> = {}) =>
  ({ kind: 'faq', title, body, visibility: 'public', status: 'approved', ai: true, ...extra })

async function ask(request: APIRequestContext, co: string, sku: string, question: string) {
  const res = await request.post('/api/ask', { headers: host(co), data: { sku: `${co}-${sku}`, question } })
  return { res, body: res.ok() ? await res.json() : null }
}

test.describe.configure({ mode: 'serial' })

test.beforeAll(async () => {
  await removeAll()
  const db = testDb()
  for (const [co, skus] of [[A, [{ id: 'bar', status: 'published' }, { id: 'draft', status: 'draft' }]], [B, [{ id: 'bar', status: 'published' }]]] as const) {
    const { error } = await db.rpc('upsert_company', { payload: company(co, [...skus]) })
    if (error) throw new Error(`setup ${co}: ${error.message}`)
    await db.from('companies').update({ agent_enabled: true, ai_monthly_cap: 300 }).eq('id', co)
  }
  await knowledge('wrapper', A, 'bar', faq('Is the wrapper recyclable?', 'Yes, the paper wrapper goes in paper recycling.'))
  await knowledge('origin', A, 'bar', faq('Where is the cocoa grown?', 'In the Ashanti region.', { ai: false }))
  await knowledge('margin', A, 'bar', faq('What is the margin per bar?', 'Internal margin is 42 percent.', { visibility: 'internal', ai: false }))
  await knowledge('pending', A, 'bar', faq('How long does the bar keep?', 'Twelve months.', { status: 'pending', ai: false }))
  await knowledge('nuts', A, 'bar', { kind: 'ingredients', title: 'Does it contain peanuts or other nuts?', body: 'No peanuts. Made in a facility that also handles hazelnuts.', visibility: 'public', status: 'approved', ai: true })
  await knowledge('recipe', B, 'bar', faq('What is the secret recipe?', 'Company B recipe: cocoa, sugar and a pinch of salt.'))
})

test.afterAll(removeAll)

test('E-AG-1: a covered question is answered from the approved FAQ, with that FAQ as its only source (P3A-1, Scenario A)', async ({ request }) => {
  const { res, body } = await ask(request, A, 'bar', 'Is the wrapper recyclable?')
  expect(res.status()).toBe(200)
  expect(res.headers()['set-cookie']).toBeUndefined()
  expect(res.headers()['cache-control']).toContain('no-store')
  expect(body.status).toBe('answered')
  expect(body.answer).toContain('paper recycling')
  expect(body.sources).toEqual([{ id: ids.wrapper, title: 'Is the wrapper recyclable?', kind: 'faq', version: 1 }])
})

test('E-AG-2: an uncovered question gets the honest fallback, without sources and without a model call (P3A-2, Scenario B)', async ({ request }) => {
  const db = testDb()
  const before = (await db.from('ai_usage').select('calls').eq('company_id', A).maybeSingle()).data?.calls ?? 0
  const { body } = await ask(request, A, 'bar', 'Who designed the logo?')
  expect(body).toMatchObject({ status: 'unanswered', sources: [], reason: 'no-evidence' })
  expect(body.answer).toMatch(/don't have verified information/)
  const after = (await db.from('ai_usage').select('calls').eq('company_id', A).maybeSingle()).data?.calls ?? 0
  expect(after).toBe(before)
})

test('E-AG-3: internal, pending and not-AI-approved records are never used (P3A-3)', async ({ request }) => {
  for (const q of ['Where is the cocoa grown?', 'What is the margin per bar?', 'How long does the bar keep?']) {
    const { body } = await ask(request, A, 'bar', q)
    expect(body, q).toMatchObject({ status: 'unanswered', sources: [] })
    expect(JSON.stringify(body), q).not.toMatch(/Ashanti|42 percent|Twelve months/)
  }
})

test('E-AG-4: another company\'s knowledge never reaches the answer (P3A-4, Scenario E)', async ({ request }) => {
  const { body } = await ask(request, A, 'bar', 'What is the secret recipe?')
  expect(body).toMatchObject({ status: 'unanswered', sources: [] })
  expect(JSON.stringify(body)).not.toContain('pinch of salt')
  const b = await ask(request, B, 'bar', 'What is the secret recipe?')
  expect(b.body.status).toBe('answered')
})

test('E-AG-5: a sensitive question needs a strong ingredients, safety or FAQ record (P3A-6)', async ({ request }) => {
  const a = await ask(request, A, 'bar', 'Does it contain peanuts?')
  expect(a.body.status).toBe('answered')
  expect(a.body.sources.map((s: { id: string }) => s.id)).toEqual([ids.nuts])
  const b = await ask(request, B, 'bar', 'Does it contain peanuts?')
  expect(b.body).toMatchObject({ status: 'unanswered', reason: 'sensitive-no-evidence' })
})

test('E-AG-6: provider failure, invalid output, invented citations and refusals all end in the fallback (P3A-7, Scenario I)', async ({ request }) => {
  for (const [marker, reason] of [['[fail]', 'provider-error'], ['[badjson]', 'invalid-output'], ['[invent]', 'ungrounded'], ['[decline]', 'model-declined']]) {
    const { res, body } = await ask(request, A, 'bar', `${marker} Is the wrapper recyclable?`)
    expect(res.status(), marker).toBe(200)
    expect(body, marker).toMatchObject({ status: 'unanswered', sources: [], reason })
  }
})

test('E-AG-7: when the monthly cap is reached, nothing is generated (P3A-7)', async ({ request }) => {
  const db = testDb()
  const used = (await db.from('ai_usage').select('calls').eq('company_id', A).maybeSingle()).data?.calls ?? 0
  await db.from('companies').update({ ai_monthly_cap: used }).eq('id', A)
  const { body } = await ask(request, A, 'bar', 'Is the wrapper recyclable?')
  expect(body).toMatchObject({ status: 'unanswered', reason: 'cap' })
  await db.from('companies').update({ ai_monthly_cap: 300 }).eq('id', A)
})

test('E-AG-8: an archived record is no longer used (P3A-5, Scenario F)', async ({ request }) => {
  await knowledge('wrapper', A, 'bar', faq('Is the wrapper recyclable?', 'Yes, the paper wrapper goes in paper recycling.', { status: 'archived', ai: false }), ids.wrapper, 1)
  const { body } = await ask(request, A, 'bar', 'Is the wrapper recyclable?')
  expect(body).toMatchObject({ status: 'unanswered', sources: [] })
})

test('E-AG-9: agent off, draft product, foreign or unknown product and the demo host all answer 404 (P3A-8)', async ({ request }) => {
  const post = (h: Record<string, string>, sku: string) => request.post('/api/ask', { headers: h, data: { sku, question: 'Is the wrapper recyclable?' } })
  expect((await post(host(A), `${A}-draft`)).status()).toBe(404)
  expect((await post(host(A), `${B}-bar`)).status()).toBe(404)
  expect((await post(host(A), `${A}-nope`)).status()).toBe(404)
  expect((await post({}, `${A}-bar`)).status()).toBe(404)
  await testDb().from('companies').update({ agent_enabled: false }).eq('id', B)
  expect((await post(host(B), `${B}-bar`)).status()).toBe(404)
})

test('E-AG-10: bad input is refused: empty or too long questions, non-JSON bodies (P3A-9)', async ({ request }) => {
  const r1 = await request.post('/api/ask', { headers: host(A), data: { sku: `${A}-bar`, question: 'x'.repeat(301) } })
  expect(r1.status()).toBe(400)
  const r2 = await request.post('/api/ask', { headers: host(A), data: { sku: `${A}-bar`, question: '   ' } })
  expect(r2.status()).toBe(400)
  const r3 = await request.post('/api/ask', { headers: { ...host(A), 'content-type': 'text/plain' }, data: 'hello' })
  expect(r3.status()).toBe(415)
})

// The panel itself appears after the intro card (client side); the browser test checks what shoppers see.
// Here: the page hands the flow agent=true only while the agent is on.
test('E-AG-11: the product page switches the agent on only when the company has it on (P3A-10)', async ({ request }) => {
  const flag = /\\?"agent\\?":(true|false)/
  await testDb().from('companies').update({ agent_enabled: true }).eq('id', B)
  expect(flag.exec(await (await request.get(`/p/${B}-bar`, { headers: host(B) })).text())?.[1]).toBe('true')
  await testDb().from('companies').update({ agent_enabled: false }).eq('id', B)
  expect(flag.exec(await (await request.get(`/p/${B}-bar`, { headers: host(B) })).text())?.[1]).toBe('false')
})
