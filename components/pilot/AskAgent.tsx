'use client'
import { useEffect, useId, useRef, useState } from 'react'
import { Loader2, Send } from 'lucide-react'
import type { Faq } from './ProductFaqs'

// "Ask about this product" (ADR 0018, placed first on the product screen by ADR 0019). No account, no cookie.
// Suggested questions are the company's approved FAQs: they answer at once from the page, with no AI call.
// Typed questions go to /api/ask, which answers only from approved knowledge and lists its sources.

const MAX = 300

type Source = { id?: string; title: string; kind: string; version?: number }
type Reply = { status: 'answered' | 'partial' | 'unanswered'; answer: string; sources: Source[] }
type Turn = { question: string; reply: Reply | null; error: string | null }

const KIND: Record<string, string> = { faq: 'FAQ', spec: 'Specification', ingredients: 'Ingredients', usage: 'Usage', safety: 'Safety', doc: 'Document', other: 'Info' }

export function AskAgent({ sku, productName, companyName, suggestions = [] }: {
  sku: string; productName: string; companyName: string; suggestions?: Faq[]
}) {
  const [question, setQuestion] = useState('')
  const [turns, setTurns] = useState<Turn[]>([])
  const [busy, setBusy] = useState(false)
  const id = useId()
  const last = useRef<HTMLLIElement>(null)

  useEffect(() => {
    last.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [turns.length])

  function suggest(f: Faq) {
    setTurns((t) => [...t, { question: f.question, reply: { status: 'answered', answer: f.body, sources: [{ title: f.question, kind: 'faq' }] }, error: null }])
  }

  async function ask(e: React.FormEvent) {
    e.preventDefault()
    const q = question.trim()
    if (!q || busy) return
    setBusy(true)
    setQuestion('')
    const turn: Turn = { question: q, reply: null, error: null }
    try {
      const res = await fetch('/api/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sku, question: q }) })
      const body = await res.json().catch(() => ({}))
      if (res.ok) turn.reply = body as Reply
      else turn.error = res.status === 429 ? 'Too many questions. Please wait a minute.' : (body.error ?? 'The assistant is not available right now.')
    } catch {
      turn.error = 'No connection. Please try again.'
    }
    setTurns((t) => [...t, turn])
    setBusy(false)
  }

  const asked = new Set(turns.map((t) => t.question))
  const open = suggestions.filter((f) => !asked.has(f.question))

  return (
    <section aria-labelledby={`${id}-h`} className="flow-rise flex w-full flex-col gap-3 rounded-3xl bg-surface p-4 text-left shadow-sm ring-1 ring-inset ring-line" data-testid="ask-panel">
      <h2 id={`${id}-h`} className="font-display text-xl font-extrabold">Ask about {productName}</h2>

      {turns.length > 0 && (
        <ol className="flex flex-col gap-3" aria-live="polite">
          {turns.map((t, i) => (
            <li key={i} ref={i === turns.length - 1 ? last : undefined} className="flex flex-col gap-2">
              <p className="self-end rounded-2xl rounded-br-md bg-[var(--company)] px-3 py-2 text-sm text-white">{t.question}</p>
              {t.error && <p role="alert" className="text-sm text-red-700">{t.error}</p>}
              {t.reply && (
                <div className="rounded-2xl rounded-bl-md bg-canvas px-3 py-2 text-sm" data-testid="ask-answer" data-status={t.reply.status}>
                  <p className="whitespace-pre-wrap leading-relaxed">{t.reply.answer}</p>
                  {t.reply.sources.length > 0 && (
                    <p className="mt-2 text-xs text-ink-secondary" data-testid="ask-sources">
                      Based on: {t.reply.sources.map((s) => `${s.title} (${KIND[s.kind] ?? s.kind}${s.version ? `, v${s.version}` : ''})`).join('; ')}
                    </p>
                  )}
                </div>
              )}
            </li>
          ))}
        </ol>
      )}

      <form onSubmit={ask} className="flex items-end gap-2">
        <label htmlFor={`${id}-q`} className="sr-only">Your question</label>
        <input
          id={`${id}-q`} value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={MAX}
          placeholder="Type your question…" data-testid="ask-input" enterKeyHint="send"
          className="min-h-12 flex-1 rounded-2xl border border-line bg-canvas px-4 text-base focus:border-[var(--company)] focus:outline-none"
        />
        <button type="submit" disabled={busy || !question.trim()} aria-label="Ask" data-testid="ask-send"
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--company)] text-white disabled:opacity-50">
          {busy ? <Loader2 aria-hidden className="h-5 w-5 animate-spin" /> : <Send aria-hidden className="h-5 w-5" />}
        </button>
      </form>

      {open.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="Suggested questions">
          {open.map((f) => (
            <li key={f.question}>
              <button type="button" onClick={() => suggest(f)} data-testid="ask-suggestion"
                className="rounded-full bg-canvas px-3 py-1.5 text-left text-sm font-medium ring-1 ring-inset ring-line hover:ring-[var(--company)]">
                {f.question}
              </button>
            </li>
          ))}
        </ul>
      )}

      <p className="text-xs text-ink-tertiary">Answers use only information approved by {companyName}. Please do not type personal details.</p>
    </section>
  )
}
