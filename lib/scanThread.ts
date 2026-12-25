// AI host conversation after a scan (ADR 0020), pure part: which chips the host offers and how an answer
// is revealed. No React, no network, so the unit tests cover it directly.

export type ActionKind = 'faq' | 'video' | 'story' | 'shop' | 'rate'

export interface Action {
  /** Stable key: the question for FAQs, the kind otherwise. */
  id: string
  kind: ActionKind
  label: string
}

export interface ThreadContent {
  /** Approved public FAQs for this product, in the company's order. */
  faqQuestions: string[]
  /** The product agent is on: questions go to the AI. */
  agent: boolean
  video: boolean
  /** Description, extra photos or links exist and the story section is on. */
  story: boolean
  shop: boolean
  rate: boolean
}

export interface ThreadProgress {
  asked: string[]
  used: ActionKind[]
  rated: boolean
}

export const MAX_FAQ_CHIPS = 3

const LABEL: Record<Exclude<ActionKind, 'faq'>, string> = {
  video: 'Watch our story',
  story: 'Tell me more',
  shop: 'Where to buy',
  rate: 'Rate it',
}

export const noProgress = (): ThreadProgress => ({ asked: [], used: [], rated: false })

/** The chips to offer now. A chip shows only when its content exists, and each is offered until used. */
export function actions(content: ThreadContent, progress: ThreadProgress = noProgress()): Action[] {
  const faqs = content.faqQuestions
    .filter((q) => !progress.asked.includes(q))
    .slice(0, MAX_FAQ_CHIPS)
    .map((q): Action => ({ id: `faq:${q}`, kind: 'faq', label: q }))
  const has: Record<Exclude<ActionKind, 'faq'>, boolean> = {
    video: content.video,
    story: content.story,
    // After a rating, buying again is the natural next step, so it moves to the front.
    shop: content.shop,
    rate: content.rate && !progress.rated,
  }
  const order: Exclude<ActionKind, 'faq'>[] = progress.rated ? ['shop', 'video', 'story'] : ['video', 'story', 'rate', 'shop']
  const rest = order
    .filter((k) => has[k] && !progress.used.includes(k))
    .map((k): Action => ({ id: k, kind: k, label: LABEL[k] }))
  return progress.rated ? [...rest, ...faqs] : [...faqs, ...rest]
}

/** Records that an action was taken. */
export function take(progress: ThreadProgress, action: Action): ThreadProgress {
  return action.kind === 'faq'
    ? { ...progress, asked: [...progress.asked, action.label] }
    : { ...progress, used: [...progress.used, action.kind] }
}

/** The host's first line. "Pick one below" only when there is something to pick. */
export function greeting(agent: boolean, product: string, company: string, choices = true): string {
  const pick = choices ? (agent ? ' Ask me anything, or pick one below.' : ' Pick one below.') : agent ? ' Ask me anything.' : ''
  return agent
    ? `Hi! I can answer questions about ${product}, using what ${company} has approved.${pick}`
    : `Hi! Here is ${product} from ${company}.${pick}`
}

export const HOST_LINE: Record<Exclude<ActionKind, 'faq'>, (product: string, company: string) => string> = {
  video: (_p, c) => `Here is the story from ${c}. Tap to play.`,
  story: (p) => `A bit more about ${p}.`,
  shop: (p) => `You can find ${p} and the rest of the range here.`,
  rate: (p) => `How do you like ${p}?`,
}

export const thanksLine = (company: string) => `Thank you! ${company} reads every rating.`

/** Total time the word-by-word reveal may take, whatever the answer's length. */
export const REVEAL_MAX_MS = 1400
const REVEAL_STEP_MS = 45

/** Splits an answer into words with staggered delays, capped so long answers do not crawl. */
export function revealWords(text: string): { word: string; delay: number }[] {
  const words = text.split(/\s+/).filter(Boolean)
  const step = words.length > 1 ? Math.min(REVEAL_STEP_MS, REVEAL_MAX_MS / (words.length - 1)) : 0
  return words.map((word, i) => ({ word, delay: Math.round(i * step) }))
}

/** When the last word has appeared: the source line fades in after this. */
export const revealEnd = (text: string) => {
  const w = revealWords(text)
  return w.length ? w[w.length - 1].delay + 350 : 0
}
