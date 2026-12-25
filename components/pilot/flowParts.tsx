'use client'

import { useActionState, useEffect, useRef, useState } from 'react'
import { Check, ExternalLink, Package, Play, Star } from 'lucide-react'
import { submitPilotFeedback, type PilotFormState } from '@/app/f/[sku]/pilotActions'
import { FREE_TEXT_MAX } from '@/lib/feedback'
import type { FlowStep } from '@/lib/companyConfig'
import type { Faq } from './ProductFaqs'

// Shared pieces of the scan experience (ScanFlow intro, HostThread conversation; ADR 0020).
// Nothing is hosted: the video plays from YouTube or Vimeo after a tap, or opens via /v/<sku>; shop links go via
// /o/<sku>; both count the click. Animations live in app/globals.css (.flow-*, .thread-*) and stop for reduced motion.

export interface FlowCompany {
  name: string
  brandColor: string
  logo: string | null
  steps: FlowStep[]
  hasVideo: boolean
  /** Player address for YouTube or Vimeo (lib/videoEmbed.ts), or null: then the video opens in a new tab. */
  videoEmbed: string | null
  /** Public product agent switched on (ADR 0018). */
  agent?: boolean
}

export interface FlowSku {
  id: string
  name: string
  format: string
  faqs?: Faq[]
  description: string
  image: string | null
  link: string | null
  /** Shown instead of the company name when set (ADR 0016). */
  brand?: string | null
  variant?: string | null
  /** Extra photos after the main one. */
  gallery?: string[]
  /** Extra links; href is the counted /o/<sku>?to=<n> address. */
  links?: { label: string; href: string }[]
}

export const host = (url: string | null) => {
  try {
    return url ? new URL(url).hostname.replace(/^www\./, '') : ''
  } catch {
    return ''
  }
}

export const primary = 'flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-[var(--company)] px-5 text-base font-semibold text-white shadow-sm hover:brightness-110 disabled:opacity-60'
export const secondary = 'flex min-h-12 w-full items-center justify-center gap-2 rounded-full px-5 text-base font-semibold text-ink-secondary hover:bg-canvas'

export function Logo({ company, size }: { company: FlowCompany; size: 'lg' | 'sm' | 'xs' }) {
  const box = size === 'lg' ? 'h-24 w-24 rounded-3xl' : size === 'sm' ? 'h-10 w-10 rounded-xl' : 'h-8 w-8 rounded-lg'
  const letter = size === 'lg' ? 'text-3xl' : 'text-base'
  return company.logo ? (
    // eslint-disable-next-line @next/next/no-img-element -- storage URL
    <img src={company.logo} alt={company.name} className={`${box} shrink-0 bg-white object-contain p-1 shadow-sm`} />
  ) : (
    <span className={`${box} ${letter} flex shrink-0 items-center justify-center bg-[var(--company)] font-display font-extrabold text-white`} aria-label={company.name}>
      {company.name.slice(0, 1).toUpperCase()}
    </span>
  )
}

export function ProductPhoto({ sku, className = '' }: { sku: FlowSku; className?: string }) {
  return sku.image ? (
    // eslint-disable-next-line @next/next/no-img-element -- storage URL, already resized on upload
    <img src={sku.image} alt={sku.name} data-testid="pilot-product-image" className={`w-full bg-surface object-cover ${className}`} />
  ) : (
    <div className={`flex w-full items-center justify-center bg-canvas ${className}`}>
      <Package aria-hidden className="h-12 w-12 text-ink-tertiary" />
    </div>
  )
}

/** Extra photos (a swipeable row) and extra links (ADR 0016). Plain <a>: no prefetch, so no fake clicks. */
export function ExtraMedia({ sku }: { sku: Pick<FlowSku, 'name' | 'gallery' | 'links'> }) {
  const gallery = sku.gallery ?? []
  const links = sku.links ?? []
  if (!gallery.length && !links.length) return null
  return (
    <div className="flex flex-col gap-3">
      {gallery.length > 0 && (
        <ul className="-mx-1 flex snap-x gap-2 overflow-x-auto px-1 pb-1" aria-label={`More photos of ${sku.name}`}>
          {gallery.map((url, k) => (
            <li key={url} className="shrink-0 snap-start">
              {/* eslint-disable-next-line @next/next/no-img-element -- storage URL, already resized on upload */}
              <img src={url} alt={`${sku.name}, photo ${k + 2}`} loading="lazy" data-testid="pilot-gallery-image" className="h-28 w-28 rounded-2xl bg-surface object-cover" />
            </li>
          ))}
        </ul>
      )}
      {links.length > 0 && (
        <ul className="flex flex-col gap-2">
          {links.map((l) => (
            <li key={l.href}>
              <a href={l.href} target="_blank" rel="noopener" data-testid="pilot-extra-link" className="flex min-h-12 items-center justify-between gap-2 rounded-2xl bg-canvas px-4 font-semibold ring-1 ring-inset ring-line hover:ring-[var(--company)]">
                {l.label} <ExternalLink aria-hidden className="h-4 w-4 shrink-0 text-ink-tertiary" />
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** The company's video: YouTube and Vimeo play in the card after a tap (nothing loads before); other links open via /v/<sku>. */
export function VideoCard({ sku, company }: { sku: FlowSku; company: FlowCompany }) {
  const [playing, setPlaying] = useState(false)
  const embed = company.videoEmbed
  const play = () => {
    setPlaying(true)
    fetch(`/v/${sku.id}`, { method: 'POST', keepalive: true }).catch(() => {})
  }
  const frame = 'group relative flex aspect-video w-full items-center justify-center overflow-hidden rounded-2xl bg-ink'
  const poster = (
    <>
      {sku.image && (
        // eslint-disable-next-line @next/next/no-img-element -- storage URL, decorative
        <img src={sku.image} alt="" className="absolute inset-0 h-full w-full object-cover opacity-50 transition-transform duration-500 group-hover:scale-105" />
      )}
      <span className="flow-pulse relative flex h-16 w-16 items-center justify-center rounded-full bg-[var(--company)] text-white shadow-lg">
        <Play aria-hidden className="ml-1 h-7 w-7 fill-white" />
      </span>
      <span className="sr-only">Play the video from {company.name}</span>
    </>
  )
  if (embed && playing) {
    return (
      <div className={frame}>
        <iframe
          src={embed}
          title={`Video from ${company.name}`}
          data-testid="flow-video-player"
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          className="absolute inset-0 h-full w-full border-0"
        />
      </div>
    )
  }
  return embed ? (
    <button type="button" onClick={play} data-testid="flow-video-play" className={frame}>{poster}</button>
  ) : (
    <a href={`/v/${sku.id}`} target="_blank" rel="noopener" data-testid="flow-video-link" className={frame}>{poster}</a>
  )
}

const MESSAGES = {
  invalid: 'Please choose 1 to 5 stars.',
  unavailable: 'Could not save your answer. Please try again.',
  'rate-limited': 'Too many answers from this network. Please try again in a minute.',
  unknown: 'This product is not available any more.',
} as const

const initial: PilotFormState = { status: 'idle' }

/** Stars, then an optional comment; onSaved runs once the rating is stored. */
export function RateCard({ sku, submissionId, onSaved }: { sku: FlowSku; submissionId: string; onSaved: () => void }) {
  const [state, action, pending] = useActionState(submitPilotFeedback, initial)
  const [rating, setRating] = useState<number | null>(null)
  const form = useRef<HTMLFormElement>(null)
  const comment = useRef<HTMLTextAreaElement>(null)
  const err = state.status === 'error' ? state : null

  useEffect(() => {
    if (state.status === 'saved') onSaved()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per saved answer
  }, [state])

  if (state.status === 'saved') {
    return (
      <div className="flex items-center gap-3" data-testid="flow-saved">
        <span className="flow-burst relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[var(--company)] text-white">
          <Check aria-hidden className="h-6 w-6" strokeWidth={2.5} />
        </span>
        <p className="font-semibold">Rating saved{rating ? `: ${rating} of 5` : ''}.</p>
      </div>
    )
  }

  return (
    <form ref={form} action={action} className="flex flex-col gap-4">
      <input type="hidden" name="sku" value={sku.id} />
      <input type="hidden" name="submission_id" value={submissionId} />
      <input type="hidden" name="stay" value="1" />
      <div aria-hidden="true" className="absolute -left-[10000px] h-px w-px overflow-hidden">
        <label>
          Website
          <input type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" />
        </label>
      </div>

      {err && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-800 ring-1 ring-red-200">{MESSAGES[err.error]}</p>}

      <fieldset className="flex justify-center gap-0.5" onChange={(e) => setRating(Number((e.target as unknown as HTMLInputElement).value))}>
        <legend className="sr-only">How do you rate this product?</legend>
        {[1, 2, 3, 4, 5].map((n) => (
          <label
            key={n}
            style={{ animationDelay: `${n * 70}ms` }}
            className="flow-star relative flex h-12 w-12 cursor-pointer items-center justify-center rounded-2xl text-[var(--company)] has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[var(--company)] [&_svg]:fill-transparent [&_svg]:transition-colors hover:[&_svg]:fill-[var(--company)]/25 has-[:checked]:[&_svg]:fill-[var(--company)] [&:has(~label_input:checked)_svg]:fill-[var(--company)]"
          >
            <input type="radio" name="rating" value={n} required defaultChecked={err?.rating === String(n)} className="sr-only" />
            <Star aria-hidden className="h-10 w-10" strokeWidth={1.6} />
            <span className="sr-only">{n === 1 ? '1 star' : `${n} stars`}</span>
          </label>
        ))}
      </fieldset>

      {(rating || err) && (
        <div className="flow-slide flex flex-col gap-3" data-testid="flow-comment">
          <label htmlFor={`comment-${submissionId}`} className="font-semibold">
            Anything to add? <span className="font-normal text-ink-tertiary">(optional)</span>
          </label>
          <textarea
            ref={comment}
            id={`comment-${submissionId}`}
            name="comment"
            rows={3}
            maxLength={FREE_TEXT_MAX}
            defaultValue={err?.comment ?? ''}
            placeholder="What do you like, or what could be better? No names, emails or phone numbers, please."
            className="rounded-2xl bg-canvas p-3 text-base ring-1 ring-inset ring-line focus:outline-none focus:ring-2 focus:ring-[var(--company)]"
          />
          <button type="submit" disabled={pending} className={primary} data-testid="pilot-feedback-submit">
            {pending ? 'Sending…' : 'Send'}
          </button>
          <button
            type="button"
            disabled={pending}
            data-testid="flow-skip-comment"
            className={secondary}
            onClick={() => {
              if (comment.current) comment.current.value = ''
              form.current?.requestSubmit()
            }}
          >
            Skip comment, send stars
          </button>
        </div>
      )}
    </form>
  )
}
