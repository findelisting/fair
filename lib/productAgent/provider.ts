import 'server-only'
import type { ChatMessage } from './core'

// The single place the product agent talks to a language model (ADR 0018, decision 9).
// Groq's OpenAI-compatible API through fetch: no SDK, no new dependency. Swapping the provider
// for a customer means changing this file only.

export interface Completion { text: string; tokensIn: number; tokensOut: number; model: string }
export type Provider = (messages: ChatMessage[]) => Promise<Completion>

export const DEFAULT_MODEL = 'openai/gpt-oss-20b'
const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions'
const TIMEOUT_MS = 10_000

/** The configured provider, or null when none is usable (then the agent answers with the fallback). */
export function provider(env: Record<string, string | undefined> = process.env): Provider | null {
  if (env.AGENT_PROVIDER === 'fake') {
    // Tests only. Never on Vercel production. A local production build (next start) needs ALLOW_FAKE_AGENT=1 as well.
    if (env.VERCEL_ENV === 'production') return null
    if (env.NODE_ENV === 'production' && env.ALLOW_FAKE_AGENT !== '1') return null
    return fakeProvider
  }
  const key = env.GROQ_API_KEY?.trim()
  if (!key) return null
  const model = env.AGENT_MODEL?.trim() || DEFAULT_MODEL
  return async (messages) => {
    const res = await fetch(GROQ_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, messages, temperature: 0, max_tokens: 600, response_format: { type: 'json_object' } }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
    })
    if (!res.ok) throw new Error(`provider status ${res.status}`)
    const body = (await res.json()) as { choices?: { message?: { content?: string } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number } }
    return {
      text: body.choices?.[0]?.message?.content ?? '',
      tokensIn: body.usage?.prompt_tokens ?? 0,
      tokensOut: body.usage?.completion_tokens ?? 0,
      model,
    }
  }
}

/**
 * Deterministic stand-in for tests (AGENT_PROVIDER=fake). Answers with the body of the first record and cites it.
 * Markers in the question drive the failure tests: [fail] throws, [badjson] returns invalid JSON,
 * [invent] cites a record that was not given, [decline] says unanswered.
 */
const fakeProvider: Provider = async (messages) => {
  const user = messages.find((m) => m.role === 'user')?.content ?? ''
  const question = /<question>([\s\S]*)<\/question>/.exec(user)?.[1] ?? ''
  const first = /<record id="([^"]+)"[^>]*>\s*<title>[\s\S]*?<\/title>\s*<body>([\s\S]*?)<\/body>/.exec(user)
  const done = (text: string) => ({ text, tokensIn: Math.ceil(user.length / 4), tokensOut: Math.ceil(text.length / 4), model: 'fake' })
  if (question.includes('[fail]')) throw new Error('fake provider failure')
  if (question.includes('[badjson]')) return done('not json')
  if (question.includes('[decline]')) return done(JSON.stringify({ status: 'unanswered', answer: '', cited: [], category: 'other' }))
  if (question.includes('[invent]')) return done(JSON.stringify({ status: 'answered', answer: 'Made up.', cited: ['00000000-0000-0000-0000-000000000000'], category: 'other' }))
  if (!first) return done(JSON.stringify({ status: 'unanswered', answer: '', cited: [], category: 'other' }))
  return done(JSON.stringify({ status: 'answered', answer: first[2].trim(), cited: [first[1]], category: 'product' }))
}
