'use client'

import { useRef, useState } from 'react'
import { Send } from 'lucide-react'
import { SourceList } from '@/components/SourceList'
import { SCOPE_LABEL } from '@/lib/agentAccess'
import { MAX_CHAT_CHARS, SUGGESTIONS, chatStatusLine, type ChatAnswer, type ChatUnknown } from '@/lib/agentChat'
import type { AgentScope } from '@/lib/demoState'
import { AnswerStream } from './AnswerStream'

// Guided chat (ADR 0014, decision 6). The thread lives in memory only: up to 10 turns, gone on reload.
// Each question goes to POST /api/agent/chat; the server checks the agent access and counts the answer.

const MAX_TURNS = 10

type Blocked = { kind: 'blocked'; text: string; needs: AgentScope[] }
type Failed = { kind: 'error'; text: string }
type Reply = ChatAnswer | ChatUnknown | Blocked | Failed
interface Turn {
  id: number
  question: string
  reply: Reply | null
}

export function AgentChat({ settingsHref }: { settingsHref: string }) {
  const [turns, setTurns] = useState<Turn[]>([])
  const [busy, setBusy] = useState(false)
  const nextId = useRef(1)

  async function ask(question: string) {
    const q = question.trim()
    if (!q || busy) return
    const id = nextId.current++
    setBusy(true)
    setTurns((t) => [...t, { id, question: q, reply: null }].slice(-MAX_TURNS))
    let reply: Reply
    try {
      const res = await fetch('/api/agent/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: q }),
        cache: 'no-store',
      })
      const body = await res.json().catch(() => null)
      if ((res.ok || res.status === 403) && body?.kind) reply = body as Reply
      else if (res.status === 429) reply = { kind: 'error', text: 'Too many questions in a minute. Please wait a moment.' }
      else reply = { kind: 'error', text: 'The answer is not available right now. Please try again in a moment.' }
    } catch {
      reply = { kind: 'error', text: 'The answer is not available right now. Please try again in a moment.' }
    }
    setTurns((t) => t.map((x) => (x.id === id ? { ...x, reply } : x)))
    setBusy(false)
  }

  return (
    <div data-testid="agent-chat" className="flex flex-col gap-3 border-t border-white/10 pt-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-display text-base font-semibold">Ask about your data</h3>
        <p className="text-xs text-mist">Guided chat: matches your question to known data questions. No external AI.</p>
      </div>

      {turns.length > 0 && (
        <ol className="flex flex-col gap-3" aria-live="polite">
          {turns.map((t) => (
            <li key={t.id} data-testid="chat-turn" className="flex flex-col gap-2">
              <p className="self-end rounded-2xl rounded-br-sm bg-night-raised px-4 py-2 text-sm text-ivory ring-1 ring-inset ring-white/10">{t.question}</p>
              <div data-testid="chat-answer" data-kind={t.reply?.kind ?? 'pending'} className="flex flex-col gap-2 rounded-xl bg-surface p-4 text-ink">
                <ReplyView reply={t.reply} settingsHref={settingsHref} onAsk={ask} />
              </div>
            </li>
          ))}
        </ol>
      )}

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          // Read the field itself, so text typed before the page finished loading is not lost.
          const input = e.currentTarget.elements.namedItem('question') as HTMLInputElement
          const q = input.value
          input.value = ''
          void ask(q)
        }}
      >
        <label htmlFor="agent-chat-input" className="sr-only">
          Ask about your data
        </label>
        <input
          id="agent-chat-input"
          data-testid="chat-input"
          name="question"
          maxLength={MAX_CHAT_CHARS}
          autoComplete="off"
          placeholder="Ask about your data, e.g. scans in Austria last week"
          className="min-h-11 flex-1 rounded-full bg-surface px-4 text-sm text-ink placeholder:text-ink-tertiary"
        />
        <button
          type="submit"
          data-testid="chat-send"
          disabled={busy}
          className="flex min-h-11 items-center gap-2 rounded-full bg-gold px-4 text-sm font-semibold text-night disabled:opacity-50"
        >
          <Send aria-hidden className="h-4 w-4" />
          Send
        </button>
      </form>
      {turns.length === 0 && <Suggestions onAsk={ask} />}
    </div>
  )
}

function Suggestions({ onAsk, light = false }: { onAsk: (q: string) => void; light?: boolean }) {
  return (
    <ul className="flex flex-wrap gap-2" aria-label="Questions the chat can answer">
      {SUGGESTIONS.map((s) => (
        <li key={s}>
          <button
            type="button"
            data-testid="chat-suggestion"
            onClick={() => onAsk(s)}
            className={
              light
                ? 'min-h-9 rounded-full px-3 text-left text-sm font-medium text-green-deep ring-1 ring-inset ring-line hover:bg-canvas'
                : 'min-h-9 rounded-full bg-night-raised px-3 text-left text-sm text-ivory ring-1 ring-inset ring-white/10 hover:ring-gold/60'
            }
          >
            {s}
          </button>
        </li>
      ))}
    </ul>
  )
}

function ReplyView({ reply, settingsHref, onAsk }: { reply: Reply | null; settingsHref: string; onAsk: (q: string) => void }) {
  if (!reply) return <p className="text-sm text-ink-secondary">Reading your question…</p>
  switch (reply.kind) {
    case 'answer':
      return (
        <>
          <p data-testid="chat-covers" className="text-xs text-ink-secondary">
            Covers: {reply.covers}
          </p>
          <AnswerStream text={reply.text} status={chatStatusLine(reply)}>
            {reply.scopes.length > 0 && (
              <p data-testid="chat-scopes" className="text-xs text-ink-secondary">
                Used: {reply.scopes.map((sc) => SCOPE_LABEL[sc]).join(', ')}
              </p>
            )}
            <SourceList sources={reply.sources} />
          </AnswerStream>
        </>
      )
    case 'unknown':
      return (
        <>
          <p data-testid="chat-unknown" className="font-display text-lg font-semibold leading-snug">
            {reply.text}
          </p>
          <p className="text-sm text-ink-secondary">Try one of these:</p>
          <Suggestions onAsk={onAsk} light />
        </>
      )
    case 'blocked':
      return (
        <p data-testid="chat-blocked" className="font-display text-lg font-semibold leading-snug">
          {reply.text}{' '}
          <a href={settingsHref} data-testid="chat-change-access" className="text-base text-green-deep underline underline-offset-2">
            Change access
          </a>
        </p>
      )
    case 'error':
      return <p className="text-sm font-semibold">{reply.text}</p>
  }
}
