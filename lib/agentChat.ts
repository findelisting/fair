// Guided chat (ADR 0014, decision 4): reads one typed question into a known intent and builds the answer
// from counted rows. No external AI, no guessing: what it cannot read gets a fixed reply with suggestions.
// Pure: no database and no server-only imports, so unit tests and the API can share it.
import type { Source } from '@/components/SourceList'
import { NO_DATA, buildPriceAnswer, formatBerlin, formatCount, formatRange, kindOf } from './agent'
import type { AgentScope } from './demoState'
import type { CompetitorProduct } from './insights'

export const MAX_CHAT_CHARS = 200

export type ChatMetric = 'scans' | 'feedback' | 'rating' | 'themes' | 'pageViews' | 'sessions' | 'videoPlays' | 'shopClicks' | 'prices' | 'help'
export type ChatGroup = 'sku' | 'market' | 'campaign' | 'device' | 'code' | 'page' | 'theme'
export type ChatPage = 'product' | 'feedback' | 'collection'

export interface ChatIntent {
  metric: ChatMetric
  group: ChatGroup | null
  sku: string | null
  market: string | null
  campaign: string | null
  page: ChatPage | null
  /** 1 (last 24 hours), 7, 30, or null for all time. */
  days: 1 | 7 | 30 | null
}

/** One row from agent_chat_counts. amount is the measured value (count, sum of ratings, or a website figure). */
export interface ChatRow {
  key: string
  label: string
  total: number
  live: number
  synthetic: number
  amount: number
  first_ts: string | null
  last_ts: string | null
}

export interface ChatAnswer {
  kind: 'answer'
  text: string
  covers: string
  scopes: AgentScope[]
  sources: Source[]
  counts?: { live: number; synthetic: number }
}

export interface ChatUnknown {
  kind: 'unknown'
  text: string
  suggestions: string[]
}

export const UNKNOWN_TEXT = "I can't answer that from your data yet."

export const SUGGESTIONS = [
  'How many scans in Austria in the last 7 days?',
  'Which bar gets the best rating?',
  'Which theme comes up most for the oat bar?',
]

export const METRIC_SCOPE: Record<ChatMetric, AgentScope[]> = {
  scans: ['qr'],
  feedback: ['qr'],
  rating: ['qr'],
  themes: ['qr'],
  pageViews: ['qr'],
  sessions: ['connected'],
  videoPlays: ['connected'],
  shopClicks: ['connected'],
  prices: ['web'],
  help: [],
}

const GROUPS_FOR: Record<ChatMetric, ChatGroup[]> = {
  scans: ['sku', 'market', 'campaign', 'device', 'code'],
  feedback: ['sku', 'market', 'campaign'],
  rating: ['sku', 'market', 'campaign'],
  themes: ['theme'],
  pageViews: ['page', 'sku', 'market', 'campaign'],
  sessions: ['sku', 'market', 'campaign'],
  videoPlays: ['sku', 'market', 'campaign'],
  shopClicks: ['sku', 'market', 'campaign'],
  prices: [],
  help: [],
}

// Names only, never two-letter codes: "at", "de" and "ch" are ordinary words (ADR 0014, stress test 3).
const MARKET_WORDS: [RegExp, string][] = [
  [/\b(germany|german)\b/, 'DE'],
  [/\b(austria|austrian)\b/, 'AT'],
  [/\b(switzerland|swiss)\b/, 'CH'],
  [/\b(france|french)\b/, 'FR'],
  [/\b(united kingdom|uk|britain|british)\b/, 'UK'],
  [/\b(ghana|ghanaian)\b/, 'GH'],
  [/\b(czechia|czech)\b/, 'CZ'],
  [/\b(slovakia|slovak)\b/, 'SK'],
]
export const MARKET_NAME: Record<string, string> = { DE: 'Germany', AT: 'Austria', CH: 'Switzerland', FR: 'France', UK: 'United Kingdom', GH: 'Ghana', CZ: 'Czechia', SK: 'Slovakia' }

const SKU_WORDS: [RegExp, string][] = [
  [/\b92\b|\bninety[ -]?two\b/, 'dark-92'],
  [/\boat\b/, 'creamy-oat'],
  [/\bhazelnut\b/, 'creamy-hazelnut'],
]
export const SKU_NAME: Record<string, string> = { 'dark-92': 'Dark 92%', 'creamy-oat': 'Vegan Creamy Oat', 'creamy-hazelnut': 'Vegan Creamy Hazelnut' }

const CAMPAIGN_WORDS: [RegExp, string][] = [
  [/\btrade ?fair\b|\bfair\b/, 'trade-fair-2027'],
  [/\bshelf\b/, 'shelf-q4-2026'],
  [/\binfluencers?\b/, 'influencer-q4-2026'],
  [/\bwrappers?\b/, 'wrapper-2026'],
]
export const CAMPAIGN_NAME: Record<string, string> = {
  'wrapper-2026': 'On-pack wrapper code',
  'shelf-q4-2026': 'Shelf talker, Q4',
  'influencer-q4-2026': 'Influencer posts, Q4',
  'trade-fair-2027': 'Trade fair stand',
}

const GROUP_WORDS: [RegExp, ChatGroup][] = [
  [/\b(markets?|countr(y|ies)|where)\b/, 'market'],
  [/\b(bars?|products?|skus?|flavou?rs?)\b/, 'sku'],
  [/\b(campaigns?|channels?)\b/, 'campaign'],
  [/\b(devices?|phones?)\b/, 'device'],
  [/\b(packaging|packs?|codes?)\b/, 'code'],
  [/\bpages\b|\bwhich page\b/, 'page'],
]

function first<T>(text: string, table: [RegExp, T][]): T | null {
  for (const [re, v] of table) if (re.test(text)) return v
  return null
}

function metricOf(t: string): ChatMetric | null {
  if (/\b(what can you|help|which questions|what do you know)\b/.test(t)) return 'help'
  if (/\b(prices?|cost|costs|charge|competitors?|comparable)\b/.test(t)) return 'prices'
  if (/\bsessions?\b/.test(t)) return 'sessions'
  if (/\b(video|videos)\b/.test(t)) return 'videoPlays'
  if (/\b(shop clicks?|clicks?)\b/.test(t)) return 'shopClicks'
  if (/\bwebsite\b/.test(t) && /\b(visits?|visitors?|views?|traffic)\b/.test(t)) return 'sessions'
  if (/\b(themes?|topics?|comes? up|mentioned|mentions?|complain\w*)\b/.test(t)) return 'themes'
  if (/\b(ratings?|rated|stars?|scores?)\b/.test(t)) return 'rating'
  if (/\b(page views?|visits?|visitors?|views?)\b/.test(t)) return 'pageViews'
  if (/\b(feedback|answers?|responses?|reviews?)\b/.test(t)) return 'feedback'
  if (/\b(scans?|scanned|scanning)\b/.test(t)) return 'scans'
  return null
}

/** Lower case, punctuation to spaces (keeps letters and digits in any script). */
export function normalise(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

/** Reads a question. Returns null when no known metric is in it. Throws nothing. */
export function parseQuestion(text: string): ChatIntent | null {
  const t = normalise(text)
  if (!t) return null
  const metric = metricOf(t)
  if (!metric) return null

  const sku = first(t, SKU_WORDS)
  const market = first(t, MARKET_WORDS)
  const campaign = first(t, CAMPAIGN_WORDS)
  const page: ChatPage | null =
    metric === 'pageViews' ? (/\bfeedback page\b/.test(t) ? 'feedback' : /\bproduct page\b/.test(t) ? 'product' : /\bcollection page\b/.test(t) ? 'collection' : null) : null

  let days: ChatIntent['days'] = null
  if (/\b(today|24 hours)\b/.test(t)) days = 1
  else if (/\b(last|past|this) week\b|\b7 days\b|\bseven days\b/.test(t)) days = 7
  else if (/\b(last|past|this) month\b|\b30 days\b|\bthirty days\b/.test(t)) days = 30

  const filtered: Partial<Record<ChatGroup, boolean>> = { sku: !!sku, market: !!market, campaign: !!campaign, page: !!page }
  const allowed = GROUPS_FOR[metric]
  let group: ChatGroup | null = metric === 'themes' ? 'theme' : null
  if (!group) {
    for (const [re, g] of GROUP_WORDS) {
      if (re.test(t) && allowed.includes(g) && !filtered[g]) {
        group = g
        break
      }
    }
  }
  return { metric, group, sku, market, campaign, page, days }
}

export type ChatCheck = { ok: true; text: string } | { ok: false; error: string }

/** Input rules for the chat API: a string of 1 to MAX_CHAT_CHARS characters after trimming. */
export function checkChatText(x: unknown): ChatCheck {
  if (typeof x !== 'string') return { ok: false, error: 'text must be a string' }
  const text = x.trim()
  if (!text) return { ok: false, error: 'text is empty' }
  if (text.length > MAX_CHAT_CHARS) return { ok: false, error: `text is longer than ${MAX_CHAT_CHARS} characters` }
  return { ok: true, text }
}

export function unknownReply(): ChatUnknown {
  return { kind: 'unknown', text: UNKNOWN_TEXT, suggestions: [...SUGGESTIONS] }
}

const UNIT: Record<Exclude<ChatMetric, 'prices' | 'help'>, string> = {
  scans: 'scans',
  feedback: 'feedback answers',
  rating: 'feedback answers',
  themes: 'theme mentions',
  pageViews: 'page visits',
  sessions: 'website sessions',
  videoPlays: 'video plays',
  shopClicks: 'shop clicks',
}

const SOURCE_NAME: Record<Exclude<ChatMetric, 'prices' | 'help'>, string> = {
  scans: 'QR scans',
  feedback: 'Feedback answers',
  rating: 'Feedback answers',
  themes: 'Feedback answers',
  pageViews: 'Finde page visits',
  sessions: 'Website analytics (demo connection)',
  videoPlays: 'Website analytics (demo connection)',
  shopClicks: 'Website analytics (demo connection)',
}

const PERIOD: Record<string, string> = { '1': 'last 24 hours', '7': 'last 7 days', '30': 'last 30 days' }

/** "Austria · Dark 92% · all campaigns · last 7 days": how the question was read. */
export function coversText(i: ChatIntent): string {
  if (i.metric === 'prices') return 'Public listings, with their dates'
  if (i.metric === 'help') return 'What the guided chat can answer'
  const parts = [
    i.market ? MARKET_NAME[i.market] : 'all markets',
    i.sku ? SKU_NAME[i.sku] : 'all bars',
    i.campaign ? CAMPAIGN_NAME[i.campaign] : 'all campaigns',
  ]
  if (i.page) parts.push(`${i.page} page`)
  parts.push(i.days ? PERIOD[String(i.days)] : 'all time')
  return parts.join(' · ')
}

/** " in Austria for Dark 92% from the Trade fair stand campaign in the last 7 days" */
function phrase(i: ChatIntent): string {
  const p: string[] = []
  if (i.page) p.push(`on the ${i.page} page`)
  if (i.market) p.push(`in ${MARKET_NAME[i.market]}`)
  if (i.sku) p.push(`for ${SKU_NAME[i.sku]}`)
  if (i.campaign) p.push(`from the ${CAMPAIGN_NAME[i.campaign]} campaign`)
  if (i.days) p.push(`in the ${PERIOD[String(i.days)]}`)
  return p.length ? ` ${p.join(' ')}` : ''
}

const avg = (r: ChatRow) => (r.total > 0 ? r.amount / r.total : 0)
const one = (n: number) => n.toLocaleString('en-GB', { minimumFractionDigits: 1, maximumFractionDigits: 1 })

function sentence(i: ChatIntent, rows: ChatRow[]): string {
  const metric = i.metric as keyof typeof UNIT
  const unit = UNIT[metric]
  const all = rows.reduce((n, r) => n + r.amount, 0)
  const answers = rows.reduce((n, r) => n + r.total, 0)
  if (rows.length === 0 || answers === 0) return NO_DATA

  if (metric === 'rating') {
    if (!i.group) return `The average rating${phrase(i)} is ${one(all / answers)} of 5, from ${formatCount(answers)} feedback answers.`
    const sorted = [...rows].filter((r) => r.total > 0).sort((a, b) => avg(b) - avg(a) || b.total - a.total || a.key.localeCompare(b.key))
    const [top, next] = sorted
    const head = `${top.label} has the best average rating${phrase(i)}: ${one(avg(top))} of 5 from ${formatCount(top.total)} answers`
    return next ? `${head}, against ${one(avg(next))} for ${next.label}.` : `${head}.`
  }

  if (!i.group) return `There ${all === 1 ? 'was' : 'were'} ${formatCount(all)} ${all === 1 ? unit.replace(/s$/, '') : unit}${phrase(i)}.`

  const [top, next] = rows
  if (metric === 'themes') {
    if (next && next.amount === top.amount) return `${top.label} and ${next.label} come up equally often${phrase(i)}: ${formatCount(top.amount)} mentions each.`
    return `${top.label} comes up most in feedback${phrase(i)}: ${formatCount(top.amount)} of ${formatCount(all)} theme mentions.`
  }
  if (next && next.amount === top.amount) return `${top.label} and ${next.label} are tied${phrase(i)} with ${formatCount(top.amount)} ${unit} each.`
  const head = `${top.label} leads${phrase(i)} with ${formatCount(top.amount)} of ${formatCount(all)} ${unit}`
  return next ? `${head}, ahead of ${next.label} with ${formatCount(next.amount)}.` : `${head}.`
}

const HELP_TEXT =
  'I count your data and show where each number comes from. Ask about scans, feedback answers, ratings, themes or page visits, by bar, market, campaign or device, for the last 7 or 30 days. With a connected website I can add sessions, video plays and shop clicks; with public web references, prices of comparable bars.'

/** The answer to a read question. Rows come from agent_chat_counts; prices from data/competitors.json. */
export function buildChatAnswer(i: ChatIntent, rows: ChatRow[], asOf: Date, products: CompetitorProduct[] = []): ChatAnswer {
  const covers = coversText(i)
  const scopes = METRIC_SCOPE[i.metric]
  if (i.metric === 'help') return { kind: 'answer', text: HELP_TEXT, covers, scopes, sources: [] }
  if (i.metric === 'prices') {
    const a = buildPriceAnswer(products, asOf)
    return { kind: 'answer', text: a.answer, covers, scopes, sources: a.sources }
  }
  const metric = i.metric
  const live = rows.reduce((n, r) => n + r.live, 0)
  const synthetic = rows.reduce((n, r) => n + r.synthetic, 0)
  const first = rows.reduce<string | null>((m, r) => (r.first_ts && (!m || r.first_ts < m) ? r.first_ts : m), null)
  const last = rows.reduce<string | null>((m, r) => (r.last_ts && (!m || r.last_ts > m) ? r.last_ts : m), null)
  const range = formatRange(first, last)
  const isWeb = METRIC_SCOPE[metric].includes('connected')
  const amount = rows.reduce((n, r) => n + r.amount, 0)
  const counted = isWeb
    ? `${formatCount(amount)} ${UNIT[metric]}, synthetic`
    : `${formatCount(live + synthetic)} ${metric === 'themes' ? 'mentions' : metric === 'rating' || metric === 'feedback' ? 'answers' : UNIT[metric]} (${formatCount(live)} live, ${formatCount(synthetic)} synthetic)`
  const detail = [covers, counted, range].filter(Boolean).join(' · ')
  return {
    kind: 'answer',
    text: sentence(i, rows),
    covers,
    scopes,
    sources: [{ name: SOURCE_NAME[metric], detail, date: formatBerlin(asOf), kind: isWeb ? 'synthetic' : kindOf(live, synthetic) }],
    counts: { live, synthetic },
  }
}

/** Status line before the answer streams in, like the fixed questions (ADR 0012). */
export function chatStatusLine(a: ChatAnswer): string {
  if (!a.counts) return a.sources.length ? `Looking at ${formatCount(a.sources.length)} public listings…` : 'Reading your question…'
  return `Looking at ${formatCount(a.counts.live + a.counts.synthetic)} records…`
}
