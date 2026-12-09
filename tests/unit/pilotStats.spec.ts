import { expect, test } from '@playwright/test'
import { AGENT_MIN_SCANS, DAYS, computePilotStats, type PilotRows, type ScanRow } from '../../lib/pilotStats'

const NOW = new Date('2026-12-03T12:00:00Z')
const products = [{ id: 'co-honey', name: 'Honey' }, { id: 'co-jam', name: 'Jam' }]
const empty: PilotRows = { products, scans: [], feedback: [], clicks: [], views: [] }

const scan = (sku: string, ts = '2026-12-03T09:00:00Z', country: string | null = 'GH', city: string | null = 'Accra', device = 'mobile'): ScanRow =>
  ({ ts, sku_id: sku, country, city, device_type: device })

test('PS-1: no rows means zeros and empty lists, never invented numbers', () => {
  const s = computePilotStats(empty, NOW)
  expect(s.totals).toEqual({ scans: 0, feedback: 0, avgRating: null, clicks: 0, videoClicks: 0, comments: 0 })
  expect(s.days).toHaveLength(DAYS)
  expect(s.days.every((d) => d.scans === 0)).toBe(true)
  expect(s.days.at(-1)!.day).toBe('2026-12-03')
  expect(s.countries).toEqual([])
  expect(s.agent).toEqual({ ready: false, needed: AGENT_MIN_SCANS, answers: [] })
  expect(s.ideas).toEqual([])
  expect(s.sources.map((x) => x.rows)).toEqual([0, 0, 0, 0, 0])
})

test('PS-2: totals, per product, country, city, device and stars count real rows', () => {
  const s = computePilotStats({
    products,
    scans: [scan('co-honey'), scan('co-honey', '2026-12-02T08:00:00Z', 'DE', 'Berlin', 'desktop'), scan('co-jam', undefined, null, null)],
    feedback: [
      { ts: '2026-12-03T10:00:00Z', sku_id: 'co-honey', rating: 5, free_text: 'Lovely' },
      { ts: '2026-12-03T11:00:00Z', sku_id: 'co-honey', rating: 4, free_text: '  ' },
    ],
    clicks: [
      { ts: '2026-12-03T10:00:00Z', sku_id: 'co-honey' },
      { ts: '2026-12-03T10:05:00Z', sku_id: 'co-honey', target: 'video' },
    ],
    views: [],
  }, NOW)
  expect(s.totals).toEqual({ scans: 3, feedback: 2, avgRating: 4.5, clicks: 1, videoClicks: 1, comments: 1 })
  expect(s.sources.find((x) => x.id === 'video')).toMatchObject({ label: 'Video clicks', rows: 1 })
  expect(s.products[0]).toMatchObject({ id: 'co-honey', scans: 2, ratings: 2, avgRating: 4.5, clicks: 1 })
  expect(s.products[1]).toMatchObject({ id: 'co-jam', scans: 1, ratings: 0, avgRating: null })
  expect(s.countries.map((c) => [c.label, c.count])).toEqual([['Germany', 1], ['Ghana', 1]])
  expect(s.cities.map((c) => c.label)).toEqual(['Accra, GH', 'Berlin, DE'])
  expect(s.devices.map((d) => [d.label, d.count])).toEqual([['Phone', 2], ['Computer', 1]])
  expect(s.stars).toEqual([{ stars: 5, count: 1 }, { stars: 4, count: 1 }, { stars: 3, count: 0 }, { stars: 2, count: 0 }, { stars: 1, count: 0 }])
  expect(s.comments).toEqual([{ ts: '2026-12-03T10:00:00Z', product: 'Honey', rating: 5, text: 'Lovely' }])
  expect(s.days.at(-1)!.scans).toBe(2)
  expect(s.days.at(-2)!.scans).toBe(1)
  expect(s.sources[0]).toMatchObject({ rows: 3, first: '2026-12-02T08:00:00Z', last: '2026-12-03T09:00:00Z' })
})

test('PS-3: the agent waits for enough scans, then answers with sources', () => {
  const few = computePilotStats({ ...empty, scans: Array.from({ length: AGENT_MIN_SCANS - 1 }, () => scan('co-honey')) }, NOW)
  expect(few.agent.ready).toBe(false)
  expect(few.agent.needed).toBe(1)

  const many = computePilotStats({
    ...empty,
    scans: [...Array.from({ length: 15 }, () => scan('co-honey')), ...Array.from({ length: 5 }, () => scan('co-jam', undefined, 'DE'))],
    feedback: [{ ts: '2026-12-03T10:00:00Z', sku_id: 'co-jam', rating: 5, free_text: null }],
  }, NOW)
  expect(many.agent.ready).toBe(true)
  expect(many.agent.answers.map((a) => a.answer)).toEqual([
    'Honey: 15 of 20 scans (75%).',
    'Ghana (15), Germany (5). 20 of 20 scans have a known country.',
    'Jam: 5 of 5 from 1 rating.',
  ])
  for (const a of many.agent.answers) expect(a.sources.length).toBeGreaterThan(0)
})

test('PS-4: ideas need data, and always state what they are based on', () => {
  const two = computePilotStats({ ...empty, feedback: [1, 2].map((r) => ({ ts: '2026-12-03T10:00:00Z', sku_id: 'co-jam', rating: r, free_text: null })) }, NOW)
  expect(two.ideas).toEqual([])

  const low = computePilotStats({ ...empty, feedback: [1, 2, 3].map((r) => ({ ts: '2026-12-03T10:00:00Z', sku_id: 'co-jam', rating: r, free_text: null })) }, NOW)
  expect(low.ideas).toEqual([{ text: 'Read the comments on Jam: its average rating is low.', basis: '3 ratings, average 2 of 5.' }])

  const quiet = computePilotStats({
    ...empty,
    scans: Array.from({ length: 30 }, () => scan('co-honey')),
    feedback: [{ ts: '2026-12-03T10:00:00Z', sku_id: 'co-honey', rating: 4, free_text: null }],
  }, NOW)
  expect(quiet.ideas.map((i) => i.basis)).toEqual(['1 answer from 30 scans (3%).'])
})
