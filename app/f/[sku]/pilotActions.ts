'use server'

import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { FREE_TEXT_MAX, cleanFreeText } from '@/lib/feedback'
import { hostPilotSku } from '@/lib/pilotCompany'
import { clientAddress, createLimiter } from '@/lib/rateLimit'
import { supabaseServer } from '@/lib/supabaseServer'

// Pilot feedback (ADR 0015, step 5): stars 1-5 and an optional comment. Nothing else.
// Same rules as the fairafric form (ADR 0003): honeypot, rate limit, one answer per form token,
// contact details in the comment are replaced by [removed]. No name, email or IP address is stored.
// Campaign and market come from the product's own code in the database, never from the URL.

const limiter = createLimiter(20, 60_000)
const SAVE_TIMEOUT_MS = 5_000
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type PilotFormState =
  | { status: 'idle' }
  | { status: 'done'; href: string }
  | { status: 'saved' }
  | { status: 'error'; error: 'invalid' | 'unavailable' | 'rate-limited' | 'unknown'; rating: string; comment: string }

export async function submitPilotFeedback(_prev: PilotFormState, form: FormData): Promise<PilotFormState> {
  const skuId = String(form.get('sku') ?? '')
  const rating = String(form.get('rating') ?? '')
  const comment = String(form.get('comment') ?? '').slice(0, 2_000)
  const h = await headers()
  const thanks = `/f/${encodeURIComponent(skuId)}/thanks`
  // With JavaScript, the form moves the browser to the thank-you page itself. A redirect from the action
  // would render that page inside the action's internal request, which no longer carries the company's host.
  // Without JavaScript the browser follows a normal redirect, which keeps the host.
  // The guided scan flow (form field stay=1) keeps the shopper on the page and moves to its next card.
  const stay = String(form.get('stay') ?? '') === '1'
  const done = (): PilotFormState => {
    if (h.get('next-action')) return stay ? { status: 'saved' } : { status: 'done', href: thanks }
    redirect(thanks)
  }

  if (String(form.get('website') ?? '').trim() !== '') return done()
  if (!limiter.allow(clientAddress(h))) return { status: 'error', error: 'rate-limited', rating, comment }

  const found = await hostPilotSku(skuId)
  if (!found) return { status: 'error', error: 'unknown', rating, comment }
  const submissionId = String(form.get('submission_id') ?? '')
  if (!/^[1-5]$/.test(rating) || !UUID.test(submissionId)) return { status: 'error', error: 'invalid', rating, comment }

  try {
    const { error } = await supabaseServer()
      .from('feedback')
      .upsert({
        sku_id: found.sku.id,
        campaign_id: found.sku.campaign_id,
        market: found.sku.market,
        rating: Number(rating),
        taste_note: '',
        free_text: cleanFreeText(comment.slice(0, FREE_TEXT_MAX * 2)),
        themes: [],
        source: 'live',
        submission_id: submissionId,
      }, { onConflict: 'submission_id', ignoreDuplicates: true })
      .abortSignal(AbortSignal.timeout(SAVE_TIMEOUT_MS))
    if (error) throw new Error(`${error.code ?? ''} ${error.message}`.trim())
  } catch (e) {
    console.error(`[feedback] pilot sku=${found.sku.id} reason=error: ${(e instanceof Error ? e.message : String(e)).slice(0, 200)}`)
    return { status: 'error', error: 'unavailable', rating, comment }
  }
  return done()
}
