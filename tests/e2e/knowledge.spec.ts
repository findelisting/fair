import { randomBytes } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { testDb } from './support/db'

const CO = 'zz-k-' + randomBytes(5).toString('hex')
const SKU = CO + '-bar'

test.beforeAll(async () => {
  const { error } = await testDb().rpc('upsert_company', {
    payload: {
      company: { id: CO, name: 'Knowledge test', website: 'https://e2e.example', brand_color: '#123456', status: 'active' },
      market: { code: 'GH', name: 'Ghana' },
      campaign: { id: CO + '-pilot', name: 'Pilot', channel: 'wrapper', starts_on: '2026-12-01', ends_on: '2027-12-01' },
      skus: [{ id: SKU, name: 'Test bar', variety: '', format: '100 g', description: '' }],
      collections: [], collection_skus: [],
      codes: [{ id: SKU, label: 'Test bar', target_type: 'product', sku_id: SKU,
        campaign_id: CO + '-pilot', market: 'GH', status: 'active' }],
    },
  })
  if (error) throw new Error(error.message)
})

test.afterAll(async () => {
  const { error } = await testDb().rpc('delete_company', { p_company: CO })
  if (error) throw new Error(error.message)
})

test('only approved public FAQs reach shoppers and archiving preserves history', async ({ request, baseURL }) => {
  const db = testDb()
  const headers = { host: `${CO}.localhost:${new URL(baseURL!).port || '80'}` }
  async function product() {
    const response = await request.get('/p/' + SKU, { headers })
    expect(response.status()).toBe(200)
    return response.text()
  }
  async function save(title: string, status: string, visibility = 'public', id: string | null = null, version = 0) {
    const { data, error } = await db.rpc('save_knowledge', {
      p_company: CO, p_id: id, p_version: version, p_products: [SKU],
      p_data: {
        kind: 'faq', title, body: title + '-answer-' + version, category: 'Storage', source: 'Wrapper',
        note: status, status, visibility, show_as_faq: visibility === 'public', ai: false,
      },
    })
    if (error) throw new Error(error.message)
    return data as string
  }

  await save('StaffOnlyMarker', 'approved', 'internal')
  await save('DraftMarker', 'draft')
  await save('PendingMarker', 'pending')
  const id = await save('StorageMarker', 'approved')
  const live = await product()
  expect(live).toContain('Frequently asked questions')
  expect(live).toContain('StorageMarker-answer-0')
  expect(live).not.toMatch(/StaffOnlyMarker|DraftMarker|PendingMarker/)

  await save('StorageMarker', 'approved', 'public', id, 1)
  const edited = await product()
  expect(edited).toContain('StorageMarker-answer-1')
  expect(edited).not.toContain('StorageMarker-answer-0')

  await save('StorageMarker', 'archived', 'public', id, 2)
  expect(await product()).not.toMatch(/StorageMarker|StaffOnlyMarker|DraftMarker|PendingMarker/)
  const { data, error } = await db.from('knowledge_versions').select('version,snapshot')
    .eq('record_id', id).order('version')
  expect(error).toBeNull()
  expect(data).toMatchObject(['approved', 'approved', 'archived'].map((status, index) => ({
    version: index + 1, snapshot: { status, products: [SKU], body: 'StorageMarker-answer-' + index },
  })))
})
