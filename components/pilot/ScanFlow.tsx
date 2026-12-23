'use client'

import { ProductFaqs, type Faq } from './ProductFaqs'
import { AskAgent } from './AskAgent'
import { useActionState, useEffect, useRef, useState } from 'react'
import { Check, ExternalLink, Package, Play, ShoppingBag, Star } from 'lucide-react'
import { submitPilotFeedback, type PilotFormState } from '@/app/f/[sku]/pilotActions'
import { FREE_TEXT_MAX } from '@/lib/feedback'
import type { FlowStep } from '@/lib/companyConfig'

// Product screen after a scan (ADR 0019, replacing the card sequence of ADR 0015's 2026-12-09 addendum).
// A short "Thanks for choosing" intro, then one screen: product, Ask (when the agent is on), FAQs, video and shop
// tiles, extra photos and links, and a rating at the bottom. The company's step switches turn sections on and off.
// Nothing is hosted: the video plays from YouTube or Vimeo after a tap, or opens via /v/<sku>; the shop goes via
// /o/<sku>; both count the click. Without JavaScript the plain product page shows (app/p/[sku]/page.tsx).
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

const INTRO_MS = 2200
const SUGGESTIONS = 4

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

/** Which sections this shopper sees: a switched-on section without its data (no video link, no shop link) drops out. */
export function screenSections(company: FlowCompany, sku: FlowSku) {
  const on = (s: FlowStep) => company.steps.includes(s)
  return {
    story: on('story'),
    rate: on('rate'),
    video: on('video') && company.hasVideo,
    shop: on('shop') && !!sku.link,
  }
}

export function ScanFlow({ company, sku, submissionId }: { company: FlowCompany; sku: FlowSku; submissionId: string }) {
  const [intro, setIntro] = useState(true)
  const heading = useRef<HTMLHeadingElement>(null)
  const show = screenSections(company, sku)
  const faqs = sku.faqs ?? []
  const suggested = company.agent ? faqs.slice(0, SUGGESTIONS) : []
  const moreFaqs = faqs.slice(suggested.length)

  // The intro moves on by itself; a tap moves on sooner.
  useEffect(() => {
    if (!intro) return
    const t = setTimeout(() => setIntro(false), INTRO_MS)
    return () => clearTimeout(t)
  }, [intro])

  // Screen readers and keyboards land on the product name once the intro is gone.
  useEffect(() => {
    if (!intro) heading.current?.focus({ preventScroll: true })
  }, [intro])

  return (
    <main
      id="main"
      data-testid="scan-flow"
      data-view={intro ? 'intro' : 'home'}
      style={{ ['--company' as string]: company.brandColor }}
      className="scan-flow relative flex min-h-[calc(100dvh-36px)] flex-col overflow-hidden bg-canvas"
    >
      {intro ? (
        <Intro company={company} sku={sku} onDone={() => setIntro(false)} />
      ) : (
        <div className="flow-card mx-auto flex w-full max-w-md flex-1 flex-col gap-6 px-5 pb-8 pt-5" data-testid="product-home">
          <header className="flex items-center gap-3">
            <Logo company={company} size="sm" />
            <p className="font-semibold" data-testid="pilot-product-brand">{sku.brand || company.name}</p>
          </header>

          <section className="flex flex-col gap-4">
            {/* Without a photo, a small placeholder instead of an empty half screen. */}
            <ProductPhoto sku={sku} className={sku.image ? 'flow-pop aspect-[4/3]' : 'flow-pop h-32'} />
            <div className="flow-rise flex flex-col gap-1.5">
              <h1 ref={heading} tabIndex={-1} className={h1} data-testid="pilot-product-name">{sku.name}</h1>
              {(sku.variant || sku.format) && (
                <p className="text-ink-secondary" data-testid="pilot-product-variant">{[sku.variant, sku.format].filter(Boolean).join(' · ')}</p>
              )}
              {show.story && sku.description && <p className="mt-1 leading-relaxed text-ink-secondary">{sku.description}</p>}
            </div>
          </section>

          {company.agent && <AskAgent sku={sku.id} productName={sku.name} companyName={company.name} suggestions={suggested} />}
          {moreFaqs.length > 0 && <ProductFaqs items={moreFaqs} title={company.agent ? 'More questions' : undefined} />}

          {(show.video || show.shop) && (
            <section className="flex flex-col gap-3" aria-label="Watch and shop">
              {show.video && <VideoSection sku={sku} company={company} />}
              {show.shop && (
                <a href={`/o/${sku.id}`} className={tile} data-testid="pilot-website-link">
                  <span className={tileIcon}><ShoppingBag aria-hidden className="h-5 w-5" /></span>
                  <span className="flex-1">
                    <span className="block font-semibold">Visit {host(sku.link)}</span>
                    <span className="block text-sm text-ink-secondary">Find {sku.name} and the rest of the range</span>
                  </span>
                  <ExternalLink aria-hidden className="h-4 w-4 shrink-0 text-ink-tertiary" />
                </a>
              )}
            </section>
          )}

          {show.story && <ExtraMedia sku={sku} />}

          {show.rate && <RateSection sku={sku} company={company} submissionId={submissionId} />}

          <p className="mt-auto pt-2 text-center text-xs text-ink-tertiary">Anonymous. We never ask for your name or contact details.</p>
        </div>
      )}
    </main>
  )
}

function Logo({ company, size }: { company: FlowCompany; size: 'lg' | 'sm' }) {
  const box = size === 'lg' ? 'h-24 w-24 rounded-3xl' : 'h-10 w-10 rounded-xl'
  const letter = size === 'lg' ? 'text-3xl' : 'text-lg'
  return company.logo ? (
    // eslint-disable-next-line @next/next/no-img-element -- storage URL
    <img src={company.logo} alt={company.name} className={`${box} bg-white object-contain p-1 shadow-sm`} />
  ) : (
    <span className={`${box} ${letter} flex shrink-0 items-center justify-center bg-[var(--company)] font-display font-extrabold text-white`} aria-label={company.name}>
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
        <span className="flow-word text-sm font-semibold uppercase tracking-[0.22em] text-[var(--company)]" style={{ animationDelay: '500ms' }}>
          Thanks for choosing
        </span>
        <span className="font-display text-4xl font-extrabold leading-tight tracking-tight" data-testid="flow-intro-name">
          {words.map((w, i) => (
            <span key={i}>
              <span className="flow-word inline-block" style={{ animationDelay: `${650 + i * 100}ms` }}>{w}</span>
              {i < words.length - 1 ? ' ' : ''}
            </span>
          ))}
        </span>
        <span className="flow-word text-ink-secondary" style={{ animationDelay: `${750 + words.length * 100}ms` }}>
          from {company.name}
        </span>
      </span>
      <span className="flow-hint relative text-xs text-ink-tertiary">Tap to continue</span>
    </button>
  )
}

const primary = 'flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-[var(--company)] px-5 text-base font-semibold text-white shadow-sm hover:brightness-110 disabled:opacity-60'
const secondary = 'flex min-h-12 w-full items-center justify-center gap-2 rounded-full px-5 text-base font-semibold text-ink-secondary hover:bg-surface'
const h1 = 'font-display text-3xl font-extrabold leading-tight tracking-tight focus:outline-none'
const tile = 'flow-rise flex min-h-16 w-full items-center gap-3 rounded-2xl bg-surface px-4 py-3 text-left ring-1 ring-inset ring-line hover:ring-[var(--company)]'
const tileIcon = 'flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--company)] text-white'
const sectionCard = 'flow-rise flex flex-col gap-4 rounded-3xl bg-surface p-4 ring-1 ring-inset ring-line'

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

function VideoSection({ sku, company }: { sku: FlowSku; company: FlowCompany }) {
  // YouTube and Vimeo play here after a tap; until then nothing is fetched from the video site.
  // Other links open in a new tab via /v/<sku>, which counts the click.
  const [playing, setPlaying] = useState(false)
  const embed = company.videoEmbed
  const play = () => {
    setPlaying(true)
    fetch(`/v/${sku.id}`, { method: 'POST', keepalive: true }).catch(() => {})
  }
  const label = (
    <>
      <span className={tileIcon}><Play aria-hidden className="ml-0.5 h-5 w-5 fill-white" /></span>
      <span className="flex-1">
        <span className="block font-semibold">Watch our story</span>
        <span className="block text-sm text-ink-secondary">See how {company.name} makes {sku.name}</span>
      </span>
    </>
  )
  if (embed && playing) {
    return (
      <div className="flow-pop relative aspect-video w-full overflow-hidden rounded-3xl bg-ink shadow-sm">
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
    <button type="button" onClick={play} data-testid="flow-video-play" className={tile}>{label}</button>
  ) : (
    <a href={`/v/${sku.id}`} target="_blank" rel="noopener" data-testid="flow-video-link" className={tile}>
      {label}
      <ExternalLink aria-hidden className="h-4 w-4 shrink-0 text-ink-tertiary" />
    </a>
  )
}

const initial: PilotFormState = { status: 'idle' }

function RateSection({ sku, company, submissionId }: { sku: FlowSku; company: FlowCompany; submissionId: string }) {
  const [state, action, pending] = useActionState(submitPilotFeedback, initial)
  const [rating, setRating] = useState<number | null>(null)
  const form = useRef<HTMLFormElement>(null)
  const comment = useRef<HTMLTextAreaElement>(null)
  const err = state.status === 'error' ? state : null

  if (state.status === 'saved') {
    return (
      <section className={`${sectionCard} items-center text-center`} data-testid="flow-saved">
        <span className="flow-burst relative flex h-14 w-14 items-center justify-center rounded-full bg-[var(--company)] text-white">
          <Check aria-hidden className="h-7 w-7" strokeWidth={2.5} />
        </span>
        <p className="font-display text-xl font-extrabold" role="status">Thank you!</p>
        <p className="text-ink-secondary">Your rating helps {company.name} make {sku.name} even better.</p>
      </section>
    )
  }

  return (
    <form ref={form} action={action} className={sectionCard} aria-labelledby="rate-title">
      <input type="hidden" name="sku" value={sku.id} />
      <input type="hidden" name="submission_id" value={submissionId} />
      <input type="hidden" name="stay" value="1" />
      <div aria-hidden="true" className="absolute -left-[10000px] h-px w-px overflow-hidden">
        <label>
          Website
          <input type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" />
        </label>
      </div>

      <h2 id="rate-title" className="text-center font-display text-xl font-extrabold">How do you like {sku.name}?</h2>

      {err && (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-800 ring-1 ring-red-200">{MESSAGES[err.error]}</p>
      )}

      <fieldset className="flex justify-center gap-1" onChange={(e) => setRating(Number((e.target as unknown as HTMLInputElement).value))}>
        <legend className="sr-only">How do you rate this product?</legend>
        {[1, 2, 3, 4, 5].map((n) => (
          <label
            key={n}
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
            className="rounded-2xl bg-canvas p-4 text-base ring-1 ring-inset ring-line focus:outline-none focus:ring-2 focus:ring-[var(--company)]"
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
