'use client'

import { useEffect, useRef, useState } from 'react'
import { ExternalLink, Info, Loader2, MessageCircleQuestion, Play, Send, ShoppingBag, Star } from 'lucide-react'
import {
  HOST_LINE, actions, greeting, noProgress, revealEnd, revealWords, take, thanksLine,
  type Action, type ActionKind, type ThreadContent, type ThreadProgress,
} from '@/lib/scanThread'
import { ExtraMedia, Logo, ProductPhoto, RateCard, VideoCard, host, type FlowCompany, type FlowSku } from './flowParts'

// AI host conversation after a scan (ADR 0020). The company's logo greets the shopper, the product card slides in,
// and chips built from the content lead on: questions go to the product agent (/api/ask, ADR 0018) and come back
// word by word with their sources; story, video, shop and rating open as cards inside the conversation.
// The thread lives in memory only. With reduced motion everything shows at once.

type Source = { id?: string; title: string; kind: string; version?: number }
type Reply = { status: 'answered' | 'partial' | 'unanswered'; answer: string; sources: Source[] }
type CardKind = Exclude<ActionKind, 'faq'>
type Item =
  | { id: number; t: 'product' }
  | { id: number; t: 'host'; text: string; alert?: boolean }
  | { id: number; t: 'user'; text: string }
  | { id: number; t: 'answer'; reply: Reply; local: boolean }
  | { id: number; t: 'card'; kind: CardKind }
type NewItem = Item extends infer I ? (I extends Item ? Omit<I, 'id'> : never) : never

const KIND: Record<string, string> = { faq: 'FAQ', spec: 'Specification', ingredients: 'Ingredients', usage: 'Usage', safety: 'Safety', doc: 'Document', other: 'Info' }
const CHIP_ICON: Record<ActionKind, typeof Play> = { faq: MessageCircleQuestion, video: Play, story: Info, shop: ShoppingBag, rate: Star }
const TYPING_MS = 700
const MAX_QUESTION = 300

const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Which sections the company switched on and has content for (the admin's section switches). */
export function threadContent(company: FlowCompany, sku: FlowSku): ThreadContent {
  const on = (s: FlowCompany['steps'][number]) => company.steps.includes(s)
  return {
    faqQuestions: (sku.faqs ?? []).map((f) => f.question),
    agent: !!company.agent,
    video: on('video') && company.hasVideo,
    story: on('story') && !!(sku.description || sku.gallery?.length || sku.links?.length),
    shop: on('shop') && !!sku.link,
    rate: on('rate'),
  }
}

export function HostThread({ company, sku, submissionId }: { company: FlowCompany; sku: FlowSku; submissionId: string }) {
  const content = threadContent(company, sku)
  const [items, setItems] = useState<Item[]>([{ id: 0, t: 'product' }])
  const [typing, setTyping] = useState(false)
  const [chips, setChips] = useState<Action[] | null>(null)
  const [busy, setBusy] = useState(true)
  const [question, setQuestion] = useState('')
  const progress = useRef<ThreadProgress>(noProgress())
  const nextId = useRef(1)
  const calm = useRef(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const end = useRef<HTMLDivElement>(null)

  const push = (...add: NewItem[]) => setItems((list) => [...list, ...add.map((i) => ({ ...i, id: nextId.current++ }) as Item)])
  const offer = () => {
    setChips(actions(content, progress.current))
    setBusy(false)
  }

  // Opening: product card (already there), typing dots, greeting, chips.
  useEffect(() => {
    calm.current = reducedMotion()
    heading.current?.focus({ preventScroll: true })
    const at = (ms: number, fn: () => void) => setTimeout(fn, calm.current ? 0 : ms)
    const timers = [
      at(650, () => setTyping(true)),
      at(1450, () => {
        setTyping(false)
        setItems((list) => (list.some((i) => i.t === 'host') ? list : [...list, { id: nextId.current++, t: 'host', text: greeting(content.agent, sku.name, company.name, actions(content).length > 0) }]))
      }),
      at(1750, offer),
    ]
    return () => timers.forEach(clearTimeout)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per visit
  }, [])

  // Keep the newest message in view once the conversation has started.
  useEffect(() => {
    if (items.length > 2 || typing) end.current?.scrollIntoView({ block: 'end', behavior: calm.current ? 'auto' : 'smooth' })
  }, [items.length, typing, chips])

  async function askAgent(q: string): Promise<NewItem> {
    try {
      const res = await fetch('/api/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sku: sku.id, question: q }) })
      const body = await res.json().catch(() => ({}))
      if (res.ok) return { t: 'answer', reply: body as Reply, local: false }
      return { t: 'host', alert: true, text: res.status === 429 ? 'Too many questions. Please wait a minute.' : (body.error ?? 'I am not available right now. Please try again.') }
    } catch {
      return { t: 'host', alert: true, text: 'No connection. Please try again.' }
    }
  }

  async function choose(action: Action | { typed: string }) {
    if (busy) return
    setBusy(true)
    setChips(null)
    const typed = 'typed' in action
    const text = typed ? action.typed : action.label
    push({ t: 'user', text })
    if (!typed) progress.current = take(progress.current, action)
    setTyping(true)
    // The typing dots show at least TYPING_MS, also when the answer is quicker.
    const minTyping = calm.current ? Promise.resolve() : sleep(TYPING_MS)

    let out: NewItem[]
    let settle = 400
    if (typed || action.kind === 'faq') {
      const faq = (sku.faqs ?? []).find((f) => f.question === text)
      const item: NewItem = content.agent || !faq
        ? await askAgent(text)
        : { t: 'answer', local: true, reply: { status: 'answered', answer: faq.body, sources: [{ title: faq.question, kind: 'faq' }] } }
      out = [item]
      if (item.t === 'answer') settle = revealEnd(item.reply.answer) + 300
    } else {
      out = [{ t: 'host', text: HOST_LINE[action.kind](sku.name, company.name) }, { t: 'card', kind: action.kind }]
    }

    await minTyping
    setTyping(false)
    push(...out)
    setTimeout(offer, calm.current ? 0 : settle)
  }

  function rated() {
    progress.current = { ...progress.current, rated: true }
    push({ t: 'host', text: thanksLine(company.name) })
    setChips(actions(content, progress.current))
  }

  function send(e: React.FormEvent) {
    e.preventDefault()
    const q = question.trim()
    if (!q || busy) return
    setQuestion('')
    void choose({ typed: q })
  }

  return (
    <div className="flex w-full flex-1 flex-col" data-testid="host-thread">
      <div role="log" aria-live="polite" aria-label={`Conversation with ${company.name}`} className="mx-auto flex w-full max-w-md flex-1 flex-col gap-3 px-4 pb-4 pt-4">
        {items.map((item) => {
          switch (item.t) {
            case 'product':
              return <ProductCard key={item.id} company={company} sku={sku} heading={heading} />
            case 'host':
              return (
                <HostRow key={item.id} company={company}>
                  <p role={item.alert ? 'alert' : undefined} className={`rounded-2xl rounded-bl-md bg-surface px-4 py-2.5 leading-relaxed shadow-sm ${item.alert ? 'text-red-700' : ''}`}>{item.text}</p>
                </HostRow>
              )
            case 'user':
              return <p key={item.id} className="thread-in-right max-w-[80%] self-end rounded-2xl rounded-br-md bg-[var(--company)] px-4 py-2.5 text-white shadow-sm">{item.text}</p>
            case 'answer':
              return (
                <HostRow key={item.id} company={company}>
                  <Answer reply={item.reply} local={item.local} companyName={company.name} />
                </HostRow>
              )
            case 'card':
              return (
                <HostRow key={item.id} company={company} wide>
                  <div className="rounded-3xl bg-surface p-3 shadow-sm" data-testid={`host-card-${item.kind}`}>
                    {item.kind === 'video' && <VideoCard sku={sku} company={company} />}
                    {item.kind === 'story' && (
                      <div className="flex flex-col gap-3 p-1">
                        {sku.description && <p className="leading-relaxed text-ink-secondary">{sku.description}</p>}
                        <ExtraMedia sku={sku} />
                      </div>
                    )}
                    {item.kind === 'shop' && (
                      <a href={`/o/${sku.id}`} data-testid="pilot-website-link" className="flex min-h-14 items-center gap-3 rounded-2xl px-2 py-1 hover:bg-canvas">
                        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--company)] text-white"><ShoppingBag aria-hidden className="h-5 w-5" /></span>
                        <span className="flex-1 font-semibold">Visit {host(sku.link)}</span>
                        <ExternalLink aria-hidden className="h-4 w-4 shrink-0 text-ink-tertiary" />
                      </a>
                    )}
                    {item.kind === 'rate' && <RateCard sku={sku} submissionId={submissionId} onSaved={rated} />}
                  </div>
                </HostRow>
              )
          }
        })}

        {typing && (
          <HostRow company={company}>
            <span className="inline-flex items-center gap-1 rounded-2xl rounded-bl-md bg-surface px-4 py-3.5 shadow-sm" data-testid="host-typing" aria-label={`${company.name} is typing`}>
              {[0, 1, 2].map((i) => <span key={i} className="typing-dot h-2 w-2 rounded-full bg-ink-tertiary" style={{ animationDelay: `${i * 150}ms` }} />)}
            </span>
          </HostRow>
        )}

        {chips && chips.length > 0 && (
          <ul className="flex flex-wrap justify-end gap-2 pl-10" aria-label="Suggestions">
            {chips.map((a, i) => {
              const Icon = CHIP_ICON[a.kind]
              return (
                <li key={a.id} className="chip-in" style={{ animationDelay: `${i * 70}ms` }}>
                  <button type="button" onClick={() => void choose(a)} data-testid="host-chip" data-kind={a.kind}
                    className="flex min-h-11 items-center gap-2 rounded-full bg-surface px-4 text-left text-sm font-semibold shadow-sm ring-1 ring-inset ring-[var(--company)]/30 hover:ring-[var(--company)]">
                    <Icon aria-hidden className="h-4 w-4 shrink-0 text-[var(--company)]" /> {a.label}
                  </button>
                </li>
              )
            })}
          </ul>
        )}
        <div ref={end} />
      </div>

      <div className="sticky bottom-0 z-10 border-t border-line bg-canvas/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-md flex-col gap-2 px-4 pb-3 pt-3">
          {content.agent && (
            <form onSubmit={send} className="flex items-center gap-2">
              <label htmlFor="host-q" className="sr-only">Ask about {sku.name}</label>
              <input
                id="host-q" value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={MAX_QUESTION} enterKeyHint="send"
                placeholder={`Ask about ${sku.name}…`} data-testid="ask-input"
                className="min-h-12 flex-1 rounded-full border border-line bg-surface px-5 text-base shadow-sm focus:border-[var(--company)] focus:outline-none"
              />
              <button type="submit" disabled={busy || !question.trim()} aria-label="Ask" data-testid="ask-send"
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[var(--company)] text-white shadow-sm transition-transform active:scale-90 disabled:opacity-50">
                {busy && typing ? <Loader2 aria-hidden className="h-5 w-5 animate-spin" /> : <Send aria-hidden className="h-5 w-5" />}
              </button>
            </form>
          )}
          <p className="text-center text-xs text-ink-tertiary">
            {content.agent ? `Answers use only information approved by ${company.name}. ` : ''}Anonymous: no account, no cookies, no names.
          </p>
        </div>
      </div>
    </div>
  )
}

function HostRow({ company, wide, children }: { company: FlowCompany; wide?: boolean; children: React.ReactNode }) {
  return (
    <div className={`thread-in-left flex items-end gap-2 ${wide ? 'w-full' : 'max-w-[88%]'}`}>
      <Logo company={company} size="xs" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}

function ProductCard({ company, sku, heading }: { company: FlowCompany; sku: FlowSku; heading: React.RefObject<HTMLHeadingElement | null> }) {
  const chips = [sku.variant, sku.format].filter((c): c is string => !!c)
  return (
    <section className="flow-pop overflow-hidden rounded-3xl bg-surface shadow-sm" data-testid="host-product">
      <div className="overflow-hidden">
        <ProductPhoto sku={sku} className={`thread-photo ${sku.image ? 'aspect-[4/3]' : 'h-28'}`} />
      </div>
      <div className="flex flex-col gap-2 p-4">
        <p className="text-sm font-semibold text-[var(--company)]" data-testid="pilot-product-brand">{sku.brand || company.name}</p>
        <h1 ref={heading} tabIndex={-1} className="font-display text-3xl font-extrabold leading-tight tracking-tight focus:outline-none" data-testid="pilot-product-name">{sku.name}</h1>
        {chips.length > 0 && (
          <ul className="flex flex-wrap gap-2" data-testid="pilot-product-variant">
            {chips.map((c, i) => (
              <li key={c} className="chip-in rounded-full bg-canvas px-3 py-1 text-sm font-medium" style={{ animationDelay: `${350 + i * 90}ms` }}>{c}</li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}

function Answer({ reply, local, companyName }: { reply: Reply; local: boolean; companyName: string }) {
  const words = revealWords(reply.answer)
  const after = revealEnd(reply.answer)
  return (
    <div className="rounded-2xl rounded-bl-md bg-surface px-4 py-2.5 shadow-sm" data-testid="ask-answer" data-status={reply.status}>
      <p className="leading-relaxed">
        <span className="sr-only">{reply.answer}</span>
        <span aria-hidden>
          {words.map((w, i) => (
            <span key={i}>{i > 0 && ' '}<span className="word-in inline-block" style={{ animationDelay: `${w.delay}ms` }}>{w.word}</span></span>
          ))}
        </span>
      </p>
      {reply.sources.length > 0 && (
        <p className="thread-fade mt-2 text-xs text-ink-secondary" style={{ animationDelay: `${after}ms` }} data-testid="ask-sources">
          {local ? `From the FAQs of ${companyName}: ` : 'Based on: '}
          {reply.sources.map((s) => `${s.title} (${KIND[s.kind] ?? s.kind}${s.version ? `, v${s.version}` : ''})`).join('; ')}
        </p>
      )}
    </div>
  )
}
