// AI host conversation, pure part (ADR 0020).
import { expect, test } from '@playwright/test'
import { MAX_FAQ_CHIPS, REVEAL_MAX_MS, actions, greeting, noProgress, revealEnd, revealWords, take, type ThreadContent } from '../../lib/scanThread'

const all: ThreadContent = {
  faqQuestions: ['Does it contain milk?', 'How should I store it?', 'Is the wrapper recyclable?', 'Where is the cocoa from?'],
  agent: true, video: true, story: true, shop: true, rate: true,
}
const kinds = (c: ThreadContent, p = noProgress()) => actions(c, p).map((a) => a.kind)

test('ST-1: chips are built from the content: FAQs first (at most three), then video, story, rate, shop', () => {
  expect(actions(all).map((a) => a.label)).toEqual([
    'Does it contain milk?', 'How should I store it?', 'Is the wrapper recyclable?', 'Watch our story', 'Tell me more', 'Rate it', 'Where to buy',
  ])
  expect(actions(all).filter((a) => a.kind === 'faq')).toHaveLength(MAX_FAQ_CHIPS)
})

test('ST-2: a chip shows only when its content exists', () => {
  expect(kinds({ ...all, faqQuestions: [], video: false, shop: false })).toEqual(['story', 'rate'])
  expect(kinds({ faqQuestions: [], agent: false, video: false, story: false, shop: false, rate: false })).toEqual([])
})

test('ST-3: an asked FAQ makes room for the next one; used actions are gone', () => {
  let p = noProgress()
  p = take(p, actions(all, p)[0])
  expect(actions(all, p).filter((a) => a.kind === 'faq').map((a) => a.label)).toEqual(['How should I store it?', 'Is the wrapper recyclable?', 'Where is the cocoa from?'])
  p = take(p, { id: 'video', kind: 'video', label: 'Watch our story' })
  expect(kinds(all, p)).not.toContain('video')
})

test('ST-4: after rating, the Rate chip is gone and Where to buy comes first', () => {
  const p = { ...take(noProgress(), { id: 'rate', kind: 'rate', label: 'Rate it' }), rated: true }
  const k = kinds(all, p)
  expect(k).not.toContain('rate')
  expect(k[0]).toBe('shop')
})

test('ST-5: the greeting says AI only when the agent is on', () => {
  expect(greeting(true, 'Bar', 'Acme')).toContain('answer questions')
  expect(greeting(false, 'Bar', 'Acme')).not.toMatch(/answer questions|AI|ask me/i)
  // Nothing to pick: no "pick one below".
  expect(greeting(false, 'Bar', 'Acme', false)).toBe('Hi! Here is Bar from Acme.')
  expect(greeting(true, 'Bar', 'Acme', false)).toMatch(/Ask me anything.$/)
})

test('ST-6: the word reveal is capped, however long the answer', () => {
  const long = Array.from({ length: 400 }, (_, i) => `w${i}`).join(' ')
  const w = revealWords(long)
  expect(w).toHaveLength(400)
  expect(w[w.length - 1].delay).toBeLessThanOrEqual(REVEAL_MAX_MS)
  expect(revealWords('One')).toEqual([{ word: 'One', delay: 0 }])
  expect(revealWords('  Yes,   it  is. ').map((x) => x.word)).toEqual(['Yes,', 'it', 'is.'])
  expect(revealEnd('')).toBe(0)
})
