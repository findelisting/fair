import { expect, test } from '@playwright/test'
import { NO_DATA } from '@/lib/agent'
import {
  METRIC_SCOPE,
  SUGGESTIONS,
  UNKNOWN_TEXT,
  buildChatAnswer,
  checkChatText,
  coversText,
  parseQuestion,
  unknownReply,
  type ChatIntent,
  type ChatRow,
} from '@/lib/agentChat'
import { competitors, findClaimWords } from '@/lib/insights'

// Slice 14 guided chat (ADR 0014, spec docs/specs/slice-14-agent-chat.md).
const asOf = new Date('2026-11-28T10:00:00Z')
const row = (key: string, label: string, amount: number, live = 0, total = amount): ChatRow => ({
  key,
  label,
  total,
  live,
  synthetic: total - live,
  amount,
  first_ts: '2026-10-01T10:00:00Z',
  last_ts: '2026-11-27T10:00:00Z',
})
const base: ChatIntent = { metric: 'scans', group: null, sku: null, market: null, campaign: null, page: null, days: null }

test('C-1: scans in Austria last week', () => {
  expect(parseQuestion('How many scans in Austria last week?')).toEqual({ ...base, market: 'AT', days: 7 })
})

test('C-2: whole words and names only', () => {
  // "at" is not Austria; "fair" is the trade fair campaign.
  expect(parseQuestion('scans at the trade fair')).toEqual({ ...base, campaign: 'trade-fair-2027' })
  // "dark" alone names no bar; "92%" does.
  expect(parseQuestion('scans of dark chocolate')?.sku).toBeNull()
  expect(parseQuestion('How often was the 92% bar scanned?')?.sku).toBe('dark-92')
  // fairafric contains "fair" but is not the campaign.
  expect(parseQuestion('fairafric scans')?.campaign).toBeNull()
})

test('C-3: feedback by market for one bar; a filtered dimension is not also the breakdown', () => {
  expect(parseQuestion('Which market has the most feedback for the oat bar?')).toEqual({ ...base, metric: 'feedback', group: 'market', sku: 'creamy-oat' })
  expect(parseQuestion('Which bar gets the best rating?')).toMatchObject({ metric: 'rating', group: 'sku' })
  expect(parseQuestion('Which campaign drove visits to the feedback page?')).toMatchObject({ metric: 'pageViews', group: 'campaign', page: 'feedback' })
  expect(parseQuestion('Which theme comes up most for the oat bar?')).toMatchObject({ metric: 'themes', group: 'theme', sku: 'creamy-oat' })
  expect(parseQuestion('scans by device this month')).toMatchObject({ metric: 'scans', group: 'device', days: 30 })
})

test('C-4: unknown text gets the fixed reply with three suggestions; bad input is refused', () => {
  for (const t of ['hello', 'Should we launch a new bar?', 'what happened at the trade fair']) expect(parseQuestion(t), t).toBeNull()
  expect(unknownReply()).toEqual({ kind: 'unknown', text: UNKNOWN_TEXT, suggestions: SUGGESTIONS })
  expect(SUGGESTIONS).toHaveLength(3)
  for (const s of SUGGESTIONS) expect(parseQuestion(s), s).not.toBeNull()
  expect(checkChatText('  scans  ')).toEqual({ ok: true, text: 'scans' })
  expect(checkChatText('').ok).toBe(false)
  expect(checkChatText('   ').ok).toBe(false)
  expect(checkChatText(42).ok).toBe(false)
  expect(checkChatText('x'.repeat(200)).ok).toBe(true)
  expect(checkChatText('x'.repeat(201)).ok).toBe(false)
})

test('C-5: scope per metric', () => {
  expect(parseQuestion('website sessions by market')).toMatchObject({ metric: 'sessions', group: 'market' })
  expect(parseQuestion('shop clicks by bar')).toMatchObject({ metric: 'shopClicks', group: 'sku' })
  expect(parseQuestion('What do comparable bars cost?')?.metric).toBe('prices')
  expect(METRIC_SCOPE.sessions).toEqual(['connected'])
  expect(METRIC_SCOPE.videoPlays).toEqual(['connected'])
  expect(METRIC_SCOPE.shopClicks).toEqual(['connected'])
  expect(METRIC_SCOPE.prices).toEqual(['web'])
  for (const m of ['scans', 'feedback', 'rating', 'themes', 'pageViews'] as const) expect(METRIC_SCOPE[m]).toEqual(['qr'])
})

test('C-6: answer sentences, covers line and sources', () => {
  const i: ChatIntent = { ...base, group: 'market', sku: 'dark-92', days: 7 }
  const a = buildChatAnswer(i, [row('AT', 'Austria', 40, 3), row('DE', 'Germany', 25)], asOf)
  expect(a.text).toBe('Austria leads for Dark 92% in the last 7 days with 40 of 65 scans, ahead of Germany with 25.')
  expect(a.covers).toBe('all markets · Dark 92% · all campaigns · last 7 days')
  expect(a.sources[0].detail).toContain('65 scans (3 live, 62 synthetic)')
  expect(a.sources[0].kind).toBe('mixed')
  expect(a.scopes).toEqual(['qr'])

  expect(buildChatAnswer(i, [row('AT', 'Austria', 5), row('DE', 'Germany', 5)], asOf).text).toBe(
    'Austria and Germany are tied for Dark 92% in the last 7 days with 5 scans each.',
  )
  expect(buildChatAnswer({ ...base, market: 'AT' }, [row('all', 'All', 42)], asOf).text).toBe('There were 42 scans in Austria.')
  expect(buildChatAnswer(base, [], asOf).text).toBe(NO_DATA)

  // Average rating to one decimal: amount is the sum of ratings, total the answers.
  const r = buildChatAnswer({ ...base, metric: 'rating', group: 'sku' }, [row('dark-92', 'Dark 92%', 40, 0, 10), row('creamy-oat', 'Vegan Creamy Oat', 45, 0, 10)], asOf)
  expect(r.text).toBe('Vegan Creamy Oat has the best average rating: 4.5 of 5 from 10 answers, against 4.0 for Dark 92%.')
  expect(buildChatAnswer({ ...base, metric: 'rating' }, [row('all', 'All', 84, 0, 20)], asOf).text).toBe('The average rating is 4.2 of 5, from 20 feedback answers.')

  // Website metrics are synthetic and summed.
  const w = buildChatAnswer({ ...base, metric: 'shopClicks', group: 'sku' }, [row('dark-92', 'Dark 92%', 120, 0, 30)], asOf)
  expect(w.sources[0]).toMatchObject({ name: 'Website analytics (demo connection)', kind: 'synthetic' })
  expect(w.scopes).toEqual(['connected'])

  // Prices come from the public listings, with URLs and dates.
  const p = buildChatAnswer({ ...base, metric: 'prices' }, [], asOf, competitors.filter((c) => c.comparesTo === 'dark-92'))
  expect(p.sources.length).toBeGreaterThan(0)
  expect(coversText({ ...base, metric: 'prices' })).toBe('Public listings, with their dates')
})

test('C-7: no chat output carries a banned claim word', () => {
  const outputs = [
    unknownReply(),
    buildChatAnswer({ ...base, metric: 'help' }, [], asOf),
    buildChatAnswer({ ...base, group: 'campaign' }, [row('a', 'A', 3), row('b', 'B', 1)], asOf),
  ]
  for (const o of outputs) expect(findClaimWords(o)).toEqual([])
})
