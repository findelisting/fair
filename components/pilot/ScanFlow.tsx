'use client'

import { ProductFaqs, type Faq } from './ProductFaqs'
import { AskAgent } from './AskAgent'
import { useActionState, useEffect, useRef, useState } from 'react'
import { ArrowLeft, Check, ExternalLink, Package, Play, RotateCcw, ShoppingBag, Star } from 'lucide-react'
import { submitPilotFeedback, type PilotFormState } from '@/app/f/[sku]/pilotActions'
import { FREE_TEXT_MAX } from '@/lib/feedback'
import type { FlowStep } from '@/lib/companyConfig'

// Guided scan flow (ADR 0015, addendum 2026-12-09). After a scan the shopper sees an animated
// "Thanks for choosing" intro with the company's logo, then one card per step the company switched on
// (story, rate, video, shop), then a closing card. Everything happens on /p/<sku>; nothing is hosted
// or embedded: the video and shop buttons go through /v/<sku> and /o/<sku>, which count the click.
// Without JavaScript the page shows the plain product page instead (see app/p/[sku]/page.tsx).
// Animations live in app/globals.css (.flow-*) and are switched off for prefers-reduced-motion.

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

type Card = 'intro' | FlowStep | 'end'

const INTRO_MS = 2600
const SAVED_MS = 1100

const MESSAGES = {
  invalid: 'Please choose 1 to 5 stars.',
  unavailable: 'Could not save your answer. Please try again.',
  'rate-limited': 'Too many answers from this network. Please try again in a minute.',
  unknown: 'This product is not available any more.',
} as const

const host = (url: string | null) => {
  try {
    return url ? new URL(url).hostname.replace(/^www\./, '') : ''
  } catch {
    return ''
  }
}

/** The cards this shopper sees: steps without their data (no story text, no video link, no shop link) drop out. */
export function flowCards(company: FlowCompany, sku: FlowSku): Card[] {
  const has: Record<FlowStep, boolean> = {
    story: true,
    rate: true,
    video: company.hasVideo,
    shop: !!sku.link,
  }
  return ['intro', ...company.steps.filter((s) => has[s]), 'end']
}

export function ScanFlow({ company, sku, submissionId }: { company: FlowCompany; sku: FlowSku; submissionId: string }) {
  const cards = flowCards(company, sku)
  const [index, setIndex] = useState(0)
  const [dir, setDir] = useState<'fwd' | 'back'>('fwd')
  const [rated, setRated] = useState(false)
  const card = cards[index]
  const heading = useRef<HTMLHeadingElement>(null)

  const go = (to: number) => {
    const next = Math.max(0, Math.min(cards.length - 1, to))
    setDir(next >= index ? 'fwd' : 'back')
    setIndex(next)
  }
  const next = () => go(index + 1)

  // The intro moves on by itself; a tap moves on sooner.
  useEffect(() => {
    if (card !== 'intro') return
    const t = setTimeout(() => go(1), INTRO_MS)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per visit to the intro
  }, [card])

  // Screen readers and keyboards land on the new card's heading.
  useEffect(() => {
    if (card !== 'intro') heading.current?.focus({ preventScroll: true })
  }, [card])

  const steps = cards.slice(1)
  const stepNo = steps.indexOf(card)

  return (
    <main
      id="main"
      data-testid="scan-flow"
      data-card={card}
      style={{ ['--company' as string]: company.brandColor }}
      className="scan-flow relative flex min-h-[calc(100dvh-36px)] flex-col overflow-hidden bg-canvas"
    >
      {card === 'intro' ? (
        <Intro company={company} sku={sku} onDone={() => go(1)} />
      ) : (
        <>
          <header className="mx-auto flex w-full max-w-md items-center justify-between gap-3 px-5 pt-5">
            <button
              type="button"
              onClick={() => go(index - 1)}
              disabled={index <= 1}
              aria-label="Back"
              className="flex h-10 w-10 items-center justify-center rounded-full text-ink-secondary hover:bg-surface disabled:invisible"
            >
              <ArrowLeft aria-hidden className="h-5 w-5" />
            </button>
            <ol className="flex items-center gap-1.5" aria-label={`Step ${stepNo + 1} of ${steps.length}`}>
              {steps.map((s, i) => (
                <li
                  key={s}
                  className={`h-1.5 rounded-full transition-all duration-300 ${i === stepNo ? 'w-6 bg-[var(--company)]' : i < stepNo ? 'w-1.5 bg-[var(--company)]/60' : 'w-1.5 bg-line'}`}
                />
              ))}
            </ol>
            {card !== 'end' ? (
              <button type="button" onClick={next} data-testid="flow-skip" className="h-10 rounded-full px-3 text-sm font-semibold text-ink-secondary hover:bg-surface">
                Skip
              </button>
            ) : (
              <span className="h-10 w-10" />
            )}
          </header>

          <div key={card} data-dir={dir} className="flow-card mx-auto flex w-full max-w-md flex-1 flex-col px-5 pb-10 pt-6">
            {card === 'story' && <StoryCard sku={sku} company={company} heading={heading} onNext={next} />}
            {card === 'rate' && (
              <RateCard
                sku={sku}
                submissionId={submissionId}
                heading={heading}
                done={rated}
                onSaved={() => {
                  setRated(true)
                  setTimeout(() => go(cards.indexOf('rate') + 1), SAVED_MS)
                }}
                onNext={next}
              />
            )}
            {card === 'video' && <VideoCard sku={sku} company={company} heading={heading} onNext={next} />}
            {card === 'shop' && <ShopCard sku={sku} heading={heading} onNext={next} />}
            {card === 'end' && <EndCard sku={sku} company={company} heading={heading} rated={rated} onRestart={() => go(1)} />}
          </div>
        </>
      )}
      <p className="pb-4 text-center text-xs text-ink-tertiary">Anonymous. We never ask for your name or contact details.</p>
    </main>
  )
}

function Logo({ company, size }: { company: FlowCompany; size: 'lg' | 'sm' }) {
  const box = size === 'lg' ? 'h-24 w-24 rounded-3xl' : 'h-12 w-12 rounded-2xl'
  return company.logo ? (
    // eslint-disable-next-line @next/next/no-img-element -- storage URL
    <img src={company.logo} alt={company.name} className={`${box} bg-white object-contain p-1.5 shadow-sm`} />
  ) : (
    <span className={`${box} flex items-center justify-center bg-[var(--company)] font-display text-3xl font-extrabold text-white`} aria-label={company.name}>
      {company.name.slice(0, 1).toUpperCase()}
    </span>
  )
}

function Intro({ company, sku, onDone }: { company: FlowCompany; sku: FlowSku; onDone: () => void }) {
  const words = sku.name.split(/\s+/)
  return (
    <button
      type="button"
      onClick={onDone}
      data-testid="flow-intro"
      className="relative flex flex-1 flex-col items-center justify-center gap-7 px-6 text-center focus:outline-none"
    >
      {sku.image && (
        // eslint-disable-next-line @next/next/no-img-element -- storage URL, decorative backdrop
        <img src={sku.image} alt="" className="flow-backdrop pointer-events-none absolute inset-0 h-full w-full object-cover opacity-20 blur-2xl" />
      )}
      <span className="relative flex h-36 w-36 items-center justify-center">
        <svg aria-hidden viewBox="0 0 100 100" className="absolute inset-0 h-full w-full -rotate-90">
          <circle cx="50" cy="50" r="46" fill="none" strokeWidth="3" className="stroke-line" />
          <circle cx="50" cy="50" r="46" fill="none" strokeWidth="3" strokeLinecap="round" pathLength={100} className="flow-ring stroke-[var(--company)]" />
        </svg>
        <span className="flow-logo">
          <Logo company={company} size="lg" />
        </span>
      </span>
      <span className="relative flex flex-col items-center gap-2">
        <span className="flow-word text-sm font-semibold uppercase tracking-[0.22em] text-[var(--company)]" style={{ animationDelay: '700ms' }}>
          Thanks for choosing
        </span>
        <span className="font-display text-4xl font-extrabold leading-tight tracking-tight" data-testid="flow-intro-name">
          {words.map((w, i) => (
            <span key={i}>
              <span className="flow-word inline-block" style={{ animationDelay: `${900 + i * 120}ms` }}>{w}</span>
              {i < words.length - 1 ? ' ' : ''}
            </span>
          ))}
        </span>
        <span className="flow-word text-ink-secondary" style={{ animationDelay: `${1000 + words.length * 120}ms` }}>
          from {company.name}
        </span>
      </span>
      <span className="flow-hint relative text-xs text-ink-tertiary">Tap to continue</span>
    </button>
  )
}

type HeadingRef = React.RefObject<HTMLHeadingElement | null>

const primary = 'flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-[var(--company)] px-5 text-base font-semibold text-white shadow-sm hover:brightness-110 disabled:opacity-60'
const secondary = 'flex min-h-12 w-full items-center justify-center gap-2 rounded-full px-5 text-base font-semibold text-ink-secondary hover:bg-surface'
const h2 = 'font-display text-3xl font-extrabold leading-tight tracking-tight focus:outline-none'

function ProductPhoto({ sku, className = '' }: { sku: FlowSku; className?: string }) {
  return sku.image ? (
    // eslint-disable-next-line @next/next/no-img-element -- storage URL, already resized on upload
    <img src={sku.image} alt={sku.name} data-testid="pilot-product-image" className={`w-full rounded-3xl bg-surface object-cover shadow-sm ${className}`} />
  ) : (
    <div className={`flex w-full items-center justify-center rounded-3xl bg-surface ring-1 ring-inset ring-line ${className}`}>
      <Package aria-hidden className="h-16 w-16 text-ink-tertiary" />
    </div>
  )
}

/** Extra photos (a swipeable row) and extra links (ADR 0016). Plain <a>: no prefetch, so no fake clicks. */
export function ExtraMedia({ sku }: { sku: Pick<FlowSku, 'name' | 'gallery' | 'links'> }) {
  const gallery = sku.gallery ?? []
  const links = sku.links ?? []
  if (!gallery.length && !links.length) return null
  return (
    <div className="flow-rise flex flex-col gap-3">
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
              <a href={l.href} target="_blank" rel="noopener" data-testid="pilot-extra-link" className="flex min-h-12 items-center justify-between gap-2 rounded-2xl bg-surface px-4 font-semibold ring-1 ring-inset ring-line hover:ring-[var(--company)]">
                {l.label} <ExternalLink aria-hidden className="h-4 w-4 shrink-0 text-ink-tertiary" />
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function StoryCard({ sku, company, heading, onNext }: { sku: FlowSku; company: FlowCompany; heading: HeadingRef; onNext: () => void }) {
  return (
    <div className="flex flex-1 flex-col gap-5">
      <ProductPhoto sku={sku} className="flow-pop aspect-[4/3]" />
      <div className="flow-rise flex flex-col gap-2">
        <p className="text-sm font-semibold text-[var(--company)]" data-testid="pilot-product-brand">{sku.brand || company.name}</p>
        <h2 ref={heading} tabIndex={-1} className={h2} data-testid="pilot-product-name">{sku.name}</h2>
        {(sku.variant || sku.format) && (
          <p className="text-ink-secondary" data-testid="pilot-product-variant">{[sku.variant, sku.format].filter(Boolean).join(' · ')}</p>
        )}
        {sku.description && <p className="mt-1 leading-relaxed text-ink-secondary">{sku.description}</p>}
      </div>
      <ExtraMedia sku={sku} />
      <ProductFaqs items={sku.faqs} />
      {company.agent && <AskAgent sku={sku.id} companyName={company.name} />}
      <div className="mt-auto pt-4">
        <button type="button" onClick={onNext} className={primary} data-testid="flow-next">Next</button>
      </div>
    </div>
  )
}

const initial: PilotFormState = { status: 'idle' }

function RateCard({ sku, submissionId, heading, done, onSaved, onNext }: {
  sku: FlowSku; submissionId: string; heading: HeadingRef; done: boolean; onSaved: () => void; onNext: () => void
}) {
  const [state, action, pending] = useActionState(submitPilotFeedback, initial)
  const [rating, setRating] = useState<number | null>(null)
  const form = useRef<HTMLFormElement>(null)
  const comment = useRef<HTMLTextAreaElement>(null)
  const err = state.status === 'error' ? state : null
  const saved = done || state.status === 'saved'

  useEffect(() => {
    if (state.status === 'saved') onSaved()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per saved answer
  }, [state])

  if (saved) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-5 text-center" data-testid="flow-saved">
        <span className="flow-burst relative flex h-20 w-20 items-center justify-center rounded-full bg-[var(--company)] text-white">
          <Check aria-hidden className="h-10 w-10" strokeWidth={2.5} />
        </span>
        <h2 ref={heading} tabIndex={-1} className={h2}>Thank you!</h2>
        <p className="text-ink-secondary">Your rating is saved.</p>
        {done && <button type="button" onClick={onNext} className={primary}>Next</button>}
      </div>
    )
  }

  return (
    <form ref={form} action={action} className="flex flex-1 flex-col gap-6">
      <input type="hidden" name="sku" value={sku.id} />
      <input type="hidden" name="submission_id" value={submissionId} />
      <input type="hidden" name="stay" value="1" />
      <div aria-hidden="true" className="absolute -left-[10000px] h-px w-px overflow-hidden">
        <label>
          Website
          <input type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" />
        </label>
      </div>

      <div className="flow-rise flex flex-col gap-1 text-center">
        <h2 ref={heading} tabIndex={-1} className={h2}>How do you like it?</h2>
        <p className="text-ink-secondary">Tap a star for {sku.name}.</p>
      </div>

      {err && (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-800 ring-1 ring-red-200">{MESSAGES[err.error]}</p>
      )}

      <fieldset className="flex justify-center gap-1" onChange={(e) => setRating(Number((e.target as unknown as HTMLInputElement).value))}>
        <legend className="sr-only">How do you rate this product?</legend>
        {[1, 2, 3, 4, 5].map((n) => (
          <label
            key={n}
            style={{ animationDelay: `${150 + n * 80}ms` }}
            className="flow-star relative flex h-14 w-14 cursor-pointer items-center justify-center rounded-2xl text-[var(--company)] has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[var(--company)] [&_svg]:fill-transparent [&_svg]:transition-colors hover:[&_svg]:fill-[var(--company)]/25 has-[:checked]:[&_svg]:fill-[var(--company)] [&:has(~label_input:checked)_svg]:fill-[var(--company)]"
          >
            <input type="radio" name="rating" value={n} required defaultChecked={err?.rating === String(n)} className="sr-only" />
            <Star aria-hidden className="h-11 w-11" strokeWidth={1.6} />
            <span className="sr-only">{n === 1 ? '1 star' : `${n} stars`}</span>
          </label>
        ))}
      </fieldset>

      {(rating || err) && (
        <div className="flow-slide flex flex-col gap-3" data-testid="flow-comment">
          <label htmlFor="comment" className="text-base font-semibold">
            Anything to add? <span className="font-normal text-ink-tertiary">(optional)</span>
          </label>
          <textarea
            ref={comment}
            id="comment"
            name="comment"
            rows={3}
            maxLength={FREE_TEXT_MAX}
            defaultValue={err?.comment ?? ''}
            placeholder="What do you like, or what could be better? No names, emails or phone numbers, please."
            className="rounded-2xl bg-surface p-4 text-base ring-1 ring-inset ring-line focus:outline-none focus:ring-2 focus:ring-[var(--company)]"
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

function VideoCard({ sku, company, heading, onNext }: { sku: FlowSku; company: FlowCompany; heading: HeadingRef; onNext: () => void }) {
  // YouTube and Vimeo play here, in the card, so "Next" carries on. The player loads only after a tap;
  // until then nothing is fetched from the video site. Other links open in a new tab via /v/<sku>.
  const [playing, setPlaying] = useState(false)
  const embed = company.videoEmbed
  const play = () => {
    setPlaying(true)
    fetch(`/v/${sku.id}`, { method: 'POST', keepalive: true }).catch(() => {})
  }
  const poster = (
    <>
      {sku.image && (
        // eslint-disable-next-line @next/next/no-img-element -- storage URL, decorative
        <img src={sku.image} alt="" className="absolute inset-0 h-full w-full object-cover opacity-60 transition-transform duration-500 group-hover:scale-105" />
      )}
      <span className="flow-pulse relative flex h-20 w-20 items-center justify-center rounded-full bg-[var(--company)] text-white shadow-lg">
        <Play aria-hidden className="ml-1 h-9 w-9 fill-white" />
      </span>
      <span className="sr-only">Play the video from {company.name}</span>
    </>
  )
  const frame = 'flow-pop group relative flex aspect-video w-full items-center justify-center overflow-hidden rounded-3xl bg-ink shadow-sm'
  return (
    <div className="flex flex-1 flex-col gap-5">
      {embed && playing ? (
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
      ) : embed ? (
        <button type="button" onClick={play} data-testid="flow-video-play" className={frame}>{poster}</button>
      ) : (
        <a href={`/v/${sku.id}`} target="_blank" rel="noopener" data-testid="flow-video-link" className={frame}>{poster}</a>
      )}
      <div className="flow-rise flex flex-col gap-2">
        <h2 ref={heading} tabIndex={-1} className={h2}>Watch our story</h2>
        <p className="text-ink-secondary">
          See how {company.name} makes {sku.name}.{embed ? '' : ' The video opens on their own channel.'}
        </p>
      </div>
      <div className="mt-auto flex flex-col gap-2 pt-4">
        {embed ? (
          !playing && (
            <button type="button" onClick={play} className={primary}>
              <Play aria-hidden className="h-5 w-5" /> Play the video
            </button>
          )
        ) : (
          <a href={`/v/${sku.id}`} target="_blank" rel="noopener" className={primary}>
            <Play aria-hidden className="h-5 w-5" /> Watch the video
          </a>
        )}
        <button type="button" onClick={onNext} className={playing ? primary : secondary} data-testid="flow-next">Next</button>
      </div>
    </div>
  )
}

function ShopCard({ sku, heading, onNext }: { sku: FlowSku; heading: HeadingRef; onNext: () => void }) {
  return (
    <div className="flex flex-1 flex-col gap-5">
      <div className="flow-pop relative">
        <ProductPhoto sku={sku} className="aspect-[4/3]" />
        <span className="absolute -bottom-4 right-5 flex h-14 w-14 items-center justify-center rounded-full bg-[var(--company)] text-white shadow-lg">
          <ShoppingBag aria-hidden className="h-6 w-6" />
        </span>
      </div>
      <div className="flow-rise flex flex-col gap-2 pt-2">
        <h2 ref={heading} tabIndex={-1} className={h2}>Want more {sku.name}?</h2>
        <p className="text-ink-secondary">Find it, and the rest of the range, on {host(sku.link)}.</p>
      </div>
      <div className="mt-auto flex flex-col gap-2 pt-4">
        <a href={`/o/${sku.id}`} className={primary} data-testid="pilot-website-link">
          Visit {host(sku.link)} <ExternalLink aria-hidden className="h-4 w-4" />
        </a>
        <button type="button" onClick={onNext} className={secondary} data-testid="flow-next">Next</button>
      </div>
    </div>
  )
}

function EndCard({ sku, company, heading, rated, onRestart }: {
  sku: FlowSku; company: FlowCompany; heading: HeadingRef; rated: boolean; onRestart: () => void
}) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-6 text-center" data-testid="flow-end">
      <span className="flow-logo">
        <Logo company={company} size="lg" />
      </span>
      <div className="flow-rise flex flex-col gap-2">
        <h2 ref={heading} tabIndex={-1} className={h2}>Enjoy your {sku.name}!</h2>
        <p className="text-ink-secondary">
          {rated ? `Thanks for your rating. It helps ${company.name} make it even better.` : `Thanks for scanning. ${company.name} is glad you are here.`}
        </p>
      </div>
      {!company.steps.includes('story') && <ProductFaqs items={sku.faqs} />}
      {company.agent && <AskAgent sku={sku.id} companyName={company.name} />}
      <button type="button" onClick={onRestart} className={secondary}>
        <RotateCcw aria-hidden className="h-4 w-4" /> Start again
      </button>
    </div>
  )
}
