// Pilot dashboard numbers (ADR 0015, step 6). Pure module: takes the company's own live rows and
// computes every number on the dashboard. No synthetic data, no estimates: a count is a count of rows.

export interface ScanRow { ts: string; sku_id: string | null; country: string | null; city: string | null; device_type: string }
export interface FeedbackRow { ts: string; sku_id: string; rating: number; free_text: string | null }
/** target is 'website' (or 'shop') for the company website, 'video' for the company's video. Missing means website. */
export interface ClickRow { ts: string; sku_id: string | null; target?: string }
export interface ViewRow { ts: string; page: string; sku_id: string | null }
export interface ProductName { id: string; name: string }

export interface PilotRows {
  products: ProductName[]
  scans: ScanRow[]
  feedback: FeedbackRow[]
  clicks: ClickRow[]
  views: ViewRow[]
}

export interface Count { key: string; label: string; count: number }

export interface ProductStats {
  id: string
  name: string
  scans: number
  ratings: number
  avgRating: number | null
  clicks: number
  feedbackViews: number
}

export interface SourceInfo { id: 'scans' | 'feedback' | 'clicks' | 'video' | 'views'; label: string; rows: number; first: string | null; last: string | null }

export interface AgentAnswer { question: string; answer: string; sources: SourceInfo[] }

export interface Idea { text: string; basis: string }

export interface PilotStats {
  totals: { scans: number; feedback: number; avgRating: number | null; clicks: number; videoClicks: number; comments: number }
  days: { day: string; scans: number }[]
  products: ProductStats[]
  countries: Count[]
  cities: Count[]
  devices: Count[]
  stars: { stars: number; count: number }[]
  comments: { ts: string; product: string; rating: number; text: string }[]
  sources: SourceInfo[]
  agent: { ready: boolean; needed: number; answers: AgentAnswer[] }
  ideas: Idea[]
}

/** The agent answers once there are this many scans; below that, any "top" answer is noise. */
export const AGENT_MIN_SCANS = 20
/** A product needs this many ratings before an idea is based on its average. */
export const IDEA_MIN_RATINGS = 3
export const DAYS = 30
const COMMENTS_SHOWN = 50

const DEVICE_LABELS: Record<string, string> = { mobile: 'Phone', tablet: 'Tablet', desktop: 'Computer', unknown: 'Unknown' }

const round1 = (n: number) => Math.round(n * 10) / 10
const avg = (xs: number[]) => (xs.length ? round1(xs.reduce((a, b) => a + b, 0) / xs.length) : null)

function countBy<T>(rows: T[], key: (r: T) => string | null, label: (k: string) => string = (k) => k): Count[] {
  const m = new Map<string, number>()
  for (const r of rows) {
    const k = key(r)
    if (k) m.set(k, (m.get(k) ?? 0) + 1)
  }
  return [...m.entries()]
    .map(([k, count]) => ({ key: k, label: label(k), count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
}

function span(rows: { ts: string }[]): { first: string | null; last: string | null } {
  if (!rows.length) return { first: null, last: null }
  let first = rows[0].ts
  let last = rows[0].ts
  for (const r of rows) {
    if (r.ts < first) first = r.ts
    if (r.ts > last) last = r.ts
  }
  return { first, last }
}

const pct = (part: number, whole: number) => Math.round((part / whole) * 100)

export function countryName(code: string): string {
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) ?? code
  } catch {
    return code
  }
}

/** Scans per UTC day for the last DAYS days, ending on `now`'s day. Days without scans are 0. */
function dailyScans(scans: ScanRow[], now: Date): { day: string; scans: number }[] {
  const end = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  const days = Array.from({ length: DAYS }, (_, i) => new Date(end - (DAYS - 1 - i) * 86_400_000).toISOString().slice(0, 10))
  const m = new Map(days.map((d) => [d, 0]))
  for (const s of scans) {
    const d = s.ts.slice(0, 10)
    if (m.has(d)) m.set(d, m.get(d)! + 1)
  }
  return days.map((day) => ({ day, scans: m.get(day)! }))
}

export function computePilotStats(rows: PilotRows, now = new Date()): PilotStats {
  const { scans, feedback, views } = rows
  const clicks = rows.clicks.filter((c) => c.target !== 'video')
  const videoClicks = rows.clicks.filter((c) => c.target === 'video')
  const names = new Map(rows.products.map((p) => [p.id, p.name]))
  const productName = (id: string | null) => (id ? names.get(id) ?? id : 'Unknown product')

  const products: ProductStats[] = rows.products.map((p) => {
    const ratings = feedback.filter((f) => f.sku_id === p.id).map((f) => f.rating)
    return {
      id: p.id,
      name: p.name,
      scans: scans.filter((s) => s.sku_id === p.id).length,
      ratings: ratings.length,
      avgRating: avg(ratings),
      clicks: clicks.filter((c) => c.sku_id === p.id).length,
      feedbackViews: views.filter((v) => v.page === 'feedback' && v.sku_id === p.id).length,
    }
  }).sort((a, b) => b.scans - a.scans || a.name.localeCompare(b.name))

  const comments = feedback
    .filter((f) => f.free_text && f.free_text.trim())
    .sort((a, b) => b.ts.localeCompare(a.ts))
    .map((f) => ({ ts: f.ts, product: productName(f.sku_id), rating: f.rating, text: f.free_text!.trim() }))

  const sources: SourceInfo[] = [
    { id: 'scans', label: 'QR scans', rows: scans.length, ...span(scans) },
    { id: 'feedback', label: 'Feedback answers', rows: feedback.length, ...span(feedback) },
    { id: 'clicks', label: 'Website clicks', rows: clicks.length, ...span(clicks) },
    { id: 'video', label: 'Video clicks', rows: videoClicks.length, ...span(videoClicks) },
    { id: 'views', label: 'Page views on Finde', rows: views.length, ...span(views) },
  ]
  const src = (...ids: SourceInfo['id'][]) => sources.filter((s) => ids.includes(s.id))

  const countries = countBy(scans, (s) => s.country, countryName)
  const cities = countBy(scans, (s) => (s.city ? `${s.city}${s.country ? `, ${s.country}` : ''}` : null))
  const devices = countBy(scans, (s) => s.device_type, (k) => DEVICE_LABELS[k] ?? k)
  const avgRating = avg(feedback.map((f) => f.rating))

  // Agent: three prepared questions, answered by code from the rows above. Each answer lists its sources.
  const ready = scans.length >= AGENT_MIN_SCANS
  const answers: AgentAnswer[] = []
  if (ready) {
    const top = products[0]
    answers.push({
      question: 'Which product is scanned most?',
      answer: top && top.scans > 0
        ? `${top.name}: ${top.scans} of ${scans.length} scans (${pct(top.scans, scans.length)}%).`
        : 'No scan is linked to a product yet.',
      sources: src('scans'),
    })
    const located = scans.filter((s) => s.country).length
    answers.push({
      question: 'Where do the scans come from?',
      answer: countries.length
        ? `${countries.slice(0, 3).map((c) => `${c.label} (${c.count})`).join(', ')}. ${located} of ${scans.length} scans have a known country.`
        : 'No scan has a known country yet.',
      sources: src('scans'),
    })
    const rated = products.filter((p) => p.ratings > 0).sort((a, b) => (b.avgRating ?? 0) - (a.avgRating ?? 0) || b.ratings - a.ratings)
    answers.push({
      question: 'What do people rate highest?',
      answer: rated.length
        ? `${rated[0].name}: ${rated[0].avgRating} of 5 from ${rated[0].ratings} rating${rated[0].ratings === 1 ? '' : 's'}.`
        : 'No ratings yet.',
      sources: src('feedback'),
    })
  }

  // Ideas: simple rules on real rows, only where there is data to base them on. Always shown as hypotheses.
  const ideas: Idea[] = []
  for (const p of products) {
    if (p.ratings >= IDEA_MIN_RATINGS && p.avgRating !== null && p.avgRating < 3.5) {
      ideas.push({
        text: `Read the comments on ${p.name}: its average rating is low.`,
        basis: `${p.ratings} ratings, average ${p.avgRating} of 5.`,
      })
    }
    if (p.ratings >= IDEA_MIN_RATINGS && p.avgRating !== null && p.avgRating >= 4.5) {
      ideas.push({
        text: `Use ${p.name} in promotion: people rate it highly.`,
        basis: `${p.ratings} ratings, average ${p.avgRating} of 5.`,
      })
    }
  }
  if (feedback.length > 0 && scans.length >= AGENT_MIN_SCANS && feedback.length / scans.length < 0.1) {
    ideas.push({
      text: 'Ask for feedback more clearly on the pack or the product page: few scans lead to an answer.',
      basis: `${feedback.length} answer${feedback.length === 1 ? "" : "s"} from ${scans.length} scans (${pct(feedback.length, scans.length)}%).`,
    })
  }

  return {
    totals: { scans: scans.length, feedback: feedback.length, avgRating, clicks: clicks.length, videoClicks: videoClicks.length, comments: comments.length },
    days: dailyScans(scans, now),
    products,
    countries,
    cities,
    devices,
    stars: [5, 4, 3, 2, 1].map((n) => ({ stars: n, count: feedback.filter((f) => f.rating === n).length })),
    comments: comments.slice(0, COMMENTS_SHOWN),
    sources,
    agent: { ready, needed: Math.max(0, AGENT_MIN_SCANS - scans.length), answers },
    ideas,
  }
}
