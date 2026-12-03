'use client'

import { useActionState, useEffect } from 'react'
import { submitPilotFeedback, type PilotFormState } from '@/app/f/[sku]/pilotActions'
import { RatingInput } from '@/components/RatingInput'
import { FREE_TEXT_MAX } from '@/lib/feedback'

// Pilot feedback form (ADR 0015, step 5): stars and an optional comment. Works without JavaScript.

const MESSAGES = {
  invalid: 'Please choose 1 to 5 stars.',
  unavailable: 'Could not save your answer. Please try again.',
  'rate-limited': 'Too many answers from this network. Please try again in a minute.',
  unknown: 'This product is not available any more.',
} as const

const initial: PilotFormState = { status: 'idle' }

export function PilotFeedbackForm({ sku, submissionId }: { sku: string; submissionId: string }) {
  const [state, action, pending] = useActionState(submitPilotFeedback, initial)
  const err = state.status === 'error' ? state : null
  useEffect(() => {
    if (state.status === 'done') window.location.assign(state.href)
  }, [state])
  return (
    <form key={JSON.stringify(state)} action={action} className="flex flex-col gap-6 rounded-3xl bg-surface p-5 ring-1 ring-inset ring-line">
      {err && (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-800 ring-1 ring-red-200">{MESSAGES[err.error]}</p>
      )}
      <input type="hidden" name="sku" value={sku} />
      <input type="hidden" name="submission_id" value={submissionId} />
      <div aria-hidden="true" className="absolute -left-[10000px] h-px w-px overflow-hidden">
        <label>
          Website
          <input type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" />
        </label>
      </div>

      <div className="[&_label]:text-[var(--company)] [&_label:has(:checked)_svg]:fill-[var(--company)] [&_label:has(~label_input:checked)_svg]:fill-[var(--company)]">
        <RatingInput question="How do you rate this product?" defaultValue={err?.rating} error={err?.error === 'invalid' ? 'Choose 1 to 5 stars' : undefined} />
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor="comment" className="text-base font-semibold">
          What do you like, or what could be better? <span className="font-normal text-ink-tertiary">(optional)</span>
        </label>
        <textarea
          id="comment"
          name="comment"
          rows={4}
          maxLength={FREE_TEXT_MAX}
          defaultValue={err?.comment ?? ''}
          placeholder="Please don't enter names, email addresses or phone numbers."
          className="rounded-2xl bg-canvas p-4 text-base ring-1 ring-inset ring-line focus:outline-none focus:ring-2 focus:ring-[var(--company)]"
        />
      </div>

      <button
        type="submit"
        disabled={pending || state.status === 'done'}
        data-testid="pilot-feedback-submit"
        className="min-h-14 rounded-full bg-[var(--company)] px-5 text-base font-semibold text-white hover:brightness-110 disabled:opacity-60"
      >
        {pending ? 'Sending…' : 'Send feedback'}
      </button>
    </form>
  )
}
