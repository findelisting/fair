'use client'
import { useId, useState } from 'react'
import { Loader2, MessageCircleQuestion, Send } from 'lucide-react'

// "Ask about this product" (ADR 0018). Optional: the page works without it. No account, no cookie.
// Answers come only from knowledge the company approved; every answer lists the records it used.

const MAX = 300

type Source = { id: string; title: string; kind: string; version: number }
type Reply = { status: 'answered' | 'partial' | 'unanswered'; answer: string; sources: Source[] }
type Turn = { question: string; reply: Reply | null; error: string | null }

const KIND: Record<string, string> = { faq: 'FAQ', spec: 'Specification', ingredients: 'Ingredients', usage: 'Usage', safety: 'Safety', doc: 'Document', other: 'Info' }

export function AskAgent({ sku, companyName }: { sku: string; companyName: string }) {
  const [open, setOpen] = useState(false)
  const [question, setQuestion] = useState('')
  const [turns, setTurns] = useState<Turn[]>([])
  const [busy, setBusy] = useState(false)
  const id = useId()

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

  if (!open) {
    return (
      <button
        type="button" onClick={() => setOpen(true)} data-testid="ask-open"
        className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-surface px-4 font-semibold ring-1 ring-inset ring-line hover:ring-[var(--company)]"
      >
        <MessageCircleQuestion aria-hidden className="h-5 w-5 text-[var(--company)]" /> Ask about this product
      </button>
    )
  }

  return (
    <section aria-labelledby={`${id}-h`} className="flex w-full flex-col gap-3 rounded-2xl bg-surface p-4 text-left ring-1 ring-inset ring-line" data-testid="ask-panel">
      <h2 id={`${id}-h`} className="font-semibold">Ask about this product</h2>
      <p className="text-xs text-ink-tertiary">Answers use only information approved by {companyName}. Please do not type personal details.</p>
      <ol className="flex flex-col gap-3" aria-live="polite">
        {turns.map((t, i) => (
          <li key={i} className="flex flex-col gap-2">
            <p className="self-end rounded-2xl bg-canvas px-3 py-2 text-sm">{t.question}</p>
            {t.error && <p role="alert" className="text-sm text-red-700">{t.error}</p>}
            {t.reply && (
              <div className="rounded-2xl px-3 py-2 text-sm ring-1 ring-inset ring-line" data-testid="ask-answer" data-status={t.reply.status}>
                <p className="whitespace-pre-wrap leading-relaxed">{t.reply.answer}</p>
                {t.reply.sources.length > 0 && (
                  <p className="mt-2 text-xs text-ink-secondary" data-testid="ask-sources">
                    Based on: {t.reply.sources.map((s) => `${s.title} (${KIND[s.kind] ?? s.kind}, v${s.version})`).join('; ')}
                  </p>
                )}
              </div>
            )}
          </li>
        ))}
      </ol>
      <form onSubmit={ask} className="flex items-end gap-2">
        <label htmlFor={`${id}-q`} className="sr-only">Your question</label>
        <input
          id={`${id}-q`} value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={MAX} autoFocus
          placeholder="e.g. Does it contain milk?" data-testid="ask-input"
          className="min-h-11 flex-1 rounded-xl border border-line bg-canvas px-3 text-base focus:border-[var(--company)] focus:outline-none"
        />
        <button type="submit" disabled={busy || !question.trim()} aria-label="Ask" data-testid="ask-send"
          className="flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--company)] text-white disabled:opacity-50">
          {busy ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <Send aria-hidden className="h-4 w-4" />}
        </button>
      </form>
    </section>
  )
}
