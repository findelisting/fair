import { ProductFaqs, type Faq } from './ProductFaqs'
import { ArrowLeft, Check, ExternalLink, MessageSquareHeart, Package } from 'lucide-react'
import type { PilotCompany, PilotSku } from '@/lib/pilotCompany'
import { ExtraMedia } from './ScanFlow'

// Shopper pages for pilot companies (ADR 0015, step 5): product, and thank-you after feedback.
// Plain <a> links everywhere, never next/link: no prefetch, so no fake page views or clicks.

const accent = (c: PilotCompany) => ({ ['--company' as string]: c.brand_color ?? '#0F6E56' })
const host = (url: string | null) => (url ? new URL(url).hostname.replace(/^www\./, '') : '')

function CompanyMark({ company }: { company: PilotCompany }) {
  return (
    <p className="flex items-center gap-2.5 text-sm font-semibold">
      {company.logo_path && (
        // eslint-disable-next-line @next/next/no-img-element -- storage URL
        <img src={company.logo_path} alt="" className="h-8 w-8 rounded-md object-contain" />
      )}
      {company.name}
    </p>
  )
}

export function PilotProductPage({ company, sku, feedbackHref, faqs }: { faqs?: Faq[]; company: PilotCompany; sku: PilotSku; feedbackHref: string }) {
  const link = sku.link ?? company.website
  return (
    <main id="main" style={accent(company)} className="min-h-[calc(100dvh-36px)] bg-canvas">
      <div className="mx-auto flex max-w-md flex-col gap-6 px-5 pb-12 pt-6 md:max-w-4xl md:flex-row md:items-start md:gap-12 md:pt-14">
        <div className="md:w-1/2">
          {sku.image_path ? (
            // eslint-disable-next-line @next/next/no-img-element -- storage URL, already resized on upload
            <img src={sku.image_path} alt={sku.name} data-testid="pilot-product-image" className="aspect-square w-full rounded-3xl bg-surface object-cover shadow-sm" />
          ) : (
            <div className="flex aspect-square w-full items-center justify-center rounded-3xl bg-surface ring-1 ring-inset ring-line">
              <Package aria-hidden className="h-16 w-16 text-ink-tertiary" />
            </div>
          )}
        </div>
        <div className="flex flex-col gap-5 md:w-1/2 md:pt-4">
          <CompanyMark company={company} />
          <div>
            {sku.brand && sku.brand !== company.name && <p className="text-sm font-semibold text-ink-secondary">{sku.brand}</p>}
            <h1 className="font-display text-4xl font-extrabold leading-tight tracking-tight" data-testid="pilot-product-name">{sku.name}</h1>
            {(sku.variant || sku.format) && <p className="mt-2 text-ink-secondary">{[sku.variant, sku.format].filter(Boolean).join(' · ')}</p>}
          </div>
          {sku.description && <p className="leading-relaxed text-ink-secondary">{sku.description}</p>}
          <ProductFaqs items={faqs} />
          <ExtraMedia sku={{ name: sku.name, gallery: sku.gallery, links: sku.links.map((l) => ({ label: l.label, href: `/o/${sku.id}?to=${l.position}` })) }} />
          <div className="flex flex-col gap-3">
            <a
              href={feedbackHref}
              data-testid="pilot-feedback-link"
              className="flex min-h-14 items-center justify-center gap-2 rounded-full bg-[var(--company)] px-5 text-base font-semibold text-white shadow-sm hover:brightness-110"
            >
              <MessageSquareHeart aria-hidden className="h-5 w-5" /> Give feedback
            </a>
            {link && (
              <a
                href={`/o/${sku.id}`}
                data-testid="pilot-website-link"
                className="flex min-h-14 items-center justify-center gap-2 rounded-full bg-surface px-5 text-base font-semibold ring-1 ring-inset ring-line hover:ring-[var(--company)]"
              >
                Visit {host(link)} <ExternalLink aria-hidden className="h-4 w-4" />
              </a>
            )}
          </div>
          <p className="text-xs text-ink-tertiary">Your answers are anonymous. We never ask for your name or contact details.</p>
        </div>
      </div>
    </main>
  )
}

export function PilotFeedbackShell({ company, sku, children }: { company: PilotCompany; sku: PilotSku; children: React.ReactNode }) {
  return (
    <main id="main" style={accent(company)} className="min-h-[calc(100dvh-36px)] bg-canvas">
      <div className="mx-auto flex max-w-md flex-col gap-6 px-5 py-8">
        <a href={`/p/${sku.id}`} className="inline-flex w-fit items-center gap-1 text-sm text-ink-secondary hover:underline">
          <ArrowLeft aria-hidden className="h-4 w-4" /> {sku.name}
        </a>
        <header className="flex items-center gap-4">
          {sku.image_path && (
            // eslint-disable-next-line @next/next/no-img-element -- storage URL
            <img src={sku.image_path} alt="" className="h-20 w-20 rounded-2xl object-cover" />
          )}
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--company)]">Your feedback</p>
            <h1 className="font-display text-2xl font-extrabold leading-tight">{sku.name}</h1>
            <p className="text-sm text-ink-secondary">{company.name}</p>
          </div>
        </header>
        {children}
      </div>
    </main>
  )
}

export function PilotThanks({ company, sku }: { company: PilotCompany; sku: PilotSku }) {
  const link = sku.link ?? company.website
  return (
    <main id="main" style={accent(company)} className="min-h-[calc(100dvh-36px)] bg-canvas px-5 py-16">
      <div className="rise-in mx-auto flex max-w-md flex-col items-center gap-5 text-center">
        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-[var(--company)] text-white">
          <Check aria-hidden className="h-8 w-8" strokeWidth={2.5} />
        </span>
        <h1 className="font-display text-4xl font-extrabold tracking-tight" data-testid="pilot-thanks">Thank you</h1>
        <p className="text-ink-secondary">Your feedback on {sku.name} is saved. It helps {company.name} make it better.</p>
        <div className="mt-2 flex w-full flex-col gap-3">
          {link && (
            <a href={`/o/${sku.id}`} className="flex min-h-14 items-center justify-center gap-2 rounded-full bg-[var(--company)] px-5 font-semibold text-white hover:brightness-110">
              Visit {host(link)} <ExternalLink aria-hidden className="h-4 w-4" />
            </a>
          )}
          <a href={`/p/${sku.id}`} className="flex min-h-14 items-center justify-center rounded-full bg-surface px-5 font-semibold ring-1 ring-inset ring-line">
            Back to {sku.name}
          </a>
        </div>
      </div>
    </main>
  )
}
