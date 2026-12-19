import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { AlertTriangle, CheckCircle2, Clock, Download, ExternalLink, Pencil } from 'lucide-react'
import { PrintButton } from '@/app/dashboard/codes/PrintButton'
import { CopyButton } from '@/components/pilot/CopyButton'
import { companyOrigin } from '@/lib/companyConfig'
import { companyHost, loadCompany, primaryDomain } from '@/lib/pilotAdmin'
import { codeUrl, qrSvg } from '@/lib/qrSheet'
import { domainState } from '@/lib/vercelDomains'
import { addDomainAction, deleteCompanyAction, renewLinkAction, setActiveAction, setAgentAction } from '../actions'

// One pilot company: dashboard link, subdomain, QR codes, edit, pause, delete (ADR 0015, step 4).
export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Company · Finde admin' }

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }

const card = 'flex flex-col gap-3 rounded-2xl bg-surface p-5 ring-1 ring-inset ring-line print:hidden'
const button = 'inline-flex min-h-10 items-center gap-1.5 rounded-full bg-canvas px-4 text-sm font-semibold ring-1 ring-inset ring-line hover:ring-green'

export default async function CompanyAdmin({ params, searchParams }: Props) {
  const { slug } = await params
  const sp = await searchParams
  const c = await loadCompany(slug)
  if (!c) notFound()

  const origin = companyOrigin(primaryDomain(), c.id)
  const host = companyHost(c.id)
  const [domain, codes] = await Promise.all([
    domainState(host),
    Promise.all(c.products.map(async (p) => {
      const url = codeUrl(origin, p.code)
      const svg = await qrSvg(url)
      return { ...p, url, svg, download: `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}` }
    })),
  ])
  const local = process.env.NODE_ENV === 'development' ? `http://${c.id}.localhost:${process.env.PORT ?? '3000'}` : null
  const active = c.status === 'active'

  return (
    <main id="main" className="mx-auto flex max-w-3xl flex-col gap-5 px-5 py-10 print:max-w-none print:p-0">
      <style>{`@page { size: A4; margin: 10mm } @media print { .qr-card { break-inside: avoid } }`}</style>
      <div className="print:hidden">
        <Link href="/admin" className="text-sm text-ink-secondary hover:underline">← Pilot companies</Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          {c.logoUrl && (
            // eslint-disable-next-line @next/next/no-img-element -- storage URL
            <img src={c.logoUrl} alt="" className="h-12 w-12 rounded-lg object-contain" />
          )}
          <h1 className="font-display text-3xl font-bold" data-testid="admin-company-name">{c.name}</h1>
          {!active && <span className="rounded-full bg-canvas px-3 py-1 text-xs font-semibold ring-1 ring-inset ring-line">Paused</span>}
          <Link className={button} href={`/admin/${c.id}/knowledge`}>Knowledge &amp; FAQs</Link>
          <Link href={`/admin/${c.id}/edit`} className={`${button} ml-auto`}><Pencil aria-hidden className="h-4 w-4" /> Edit</Link>
        </div>
      </div>

      <section className={card} aria-labelledby="link-title">
        <h2 id="link-title" className="font-semibold">Dashboard link for {c.name}</h2>
        {sp.link === 'new' && <p role="status" className="text-sm font-medium text-green-deep">New link made. The old link no longer works.</p>}
        {c.dashboardLink ? (
          <>
            <p className="break-all rounded-xl bg-canvas px-3.5 py-2.5 font-mono text-sm" data-testid="dashboard-link">{c.dashboardLink}</p>
            <div className="flex flex-wrap gap-2">
              <CopyButton text={c.dashboardLink} label="Copy link" />
              {local && <a href={`${local}/d/${c.dashboardLink.split('/d/')[1]}`} className={button}>Open locally <ExternalLink aria-hidden className="h-4 w-4" /></a>}
            </div>
            <p className="text-xs text-ink-tertiary">No password: anyone with this link sees the dashboard. Send it only to {c.name}.</p>
          </>
        ) : (
          <p className="text-sm text-ink-secondary">The link cannot be shown (the app secret changed). Make a new one.</p>
        )}
        <form action={renewLinkAction}>
          <input type="hidden" name="slug" value={c.id} />
          <button type="submit" className="text-sm font-semibold text-ink-secondary underline underline-offset-2 hover:text-ink">Make a new link (the old one stops working)</button>
        </form>
      </section>

      <section className={card} aria-labelledby="domain-title">
        <h2 id="domain-title" className="font-semibold">Subdomain</h2>
        <p className="font-mono text-sm">{host}</p>
        {domain.state === 'ready' && <p className="flex items-center gap-2 text-sm text-green-deep"><CheckCircle2 aria-hidden className="h-4 w-4" /> Live on Vercel.</p>}
        {domain.state === 'pending' && <p className="flex items-center gap-2 text-sm text-ink-secondary"><Clock aria-hidden className="h-4 w-4" /> {domain.detail}</p>}
        {domain.state === 'manual' && (
          <p className="text-sm text-ink-secondary">
            Add <span className="font-mono">{host}</span> in Vercel: demo project → Settings → Domains. ({domain.reason})
          </p>
        )}
        {(domain.state === 'missing' || domain.state === 'error') && (
          <div className="flex flex-wrap items-center gap-3">
            <p className="flex items-center gap-2 text-sm text-red-700">
              <AlertTriangle aria-hidden className="h-4 w-4" /> {domain.state === 'missing' ? 'Not on the Vercel project yet.' : domain.detail}
            </p>
            <form action={addDomainAction}>
              <input type="hidden" name="slug" value={c.id} />
              <button type="submit" className={button}>Add to Vercel</button>
            </form>
          </div>
        )}
        <a href={origin} className="inline-flex w-fit items-center gap-1 text-sm font-semibold text-green hover:underline">Open {host} <ExternalLink aria-hidden className="h-4 w-4" /></a>
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="qr-title">
        <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
          <h2 id="qr-title" className="font-semibold">QR codes</h2>
          <PrintButton />
        </div>
        <p className="text-sm text-ink-secondary print:hidden">Each code opens the product page with a feedback form. Print at 100%, at least 2 cm wide.</p>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 print:grid-cols-3 print:gap-0">
          {codes.map((p) => (
            <li key={p.code} data-testid="admin-qr" data-url={p.url} className="qr-card flex flex-col items-center gap-2 rounded-2xl bg-surface p-4 text-center ring-1 ring-inset ring-line print:rounded-none print:ring-0 print:border print:border-dashed print:border-ink-tertiary/40">
              <div className="h-32 w-32 [&>svg]:h-full [&>svg]:w-full print:h-[35mm] print:w-[35mm]" dangerouslySetInnerHTML={{ __html: p.svg }} />
              <p className="text-sm font-semibold leading-snug">{p.name}</p>
              {!p.published && (
                <p data-testid="admin-qr-draft" className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800 ring-1 ring-inset ring-amber-200">
                  Draft: code off until published
                </p>
              )}
              <p className="break-all font-mono text-[10px] text-ink-secondary">{p.url}</p>
              <a href={p.download} download={`${p.code}.svg`} className="inline-flex items-center gap-1 text-xs font-semibold text-green hover:underline print:hidden">
                <Download aria-hidden className="h-3.5 w-3.5" /> SVG
              </a>
            </li>
          ))}
        </ul>
      </section>

      <section id="agent" className={card} aria-labelledby="agent-title">
        <h2 id="agent-title" className="font-semibold">Product AI agent: {c.agent.enabled ? 'on' : 'off'}</h2>
        <p className="text-sm text-ink-secondary">
          Shoppers can ask questions on the product pages. Answers use only knowledge that is approved, public and allowed for AI
          (Knowledge &amp; FAQs). Without such knowledge, the agent says it has no verified information.
        </p>
        <p className="text-sm" data-testid="agent-usage">
          This month: {c.agent.callsThisMonth} of {c.agent.cap} AI answers used ({c.agent.tokensThisMonth.toLocaleString('en')} tokens).
        </p>
        <form action={setAgentAction}>
          <input type="hidden" name="slug" value={c.id} />
          <input type="hidden" name="enabled" value={c.agent.enabled ? 'false' : 'true'} />
          <button type="submit" className={button} data-testid="agent-toggle">{c.agent.enabled ? 'Switch off' : 'Switch on'}</button>
        </form>
      </section>

      <section className={card} aria-labelledby="status-title">
        <h2 id="status-title" className="font-semibold">{active ? 'Pause the pilot' : 'Resume the pilot'}</h2>
        <p className="text-sm text-ink-secondary">
          {active ? 'Paused codes show a "code no longer active" page and record nothing. The dashboard keeps working.' : 'The codes record scans again.'}
        </p>
        <form action={setActiveAction}>
          <input type="hidden" name="slug" value={c.id} />
          <input type="hidden" name="active" value={active ? 'false' : 'true'} />
          <button type="submit" className={button}>{active ? 'Pause' : 'Resume'}</button>
        </form>
      </section>

      <section id="danger" className={`${card} ring-red-200`} aria-labelledby="delete-title">
        <h2 id="delete-title" className="font-semibold text-red-800">Delete company</h2>
        <p className="text-sm text-ink-secondary">
          Deletes {c.name}, every scan, answer and click it collected, its photos and its subdomain. This cannot be undone. Printed codes stop working.
        </p>
        <form action={deleteCompanyAction} className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="slug" value={c.id} />
          <label className="flex flex-col gap-1 text-sm font-semibold">
            <span>Type <span className="font-mono">{c.id}</span> to confirm</span>
            <input name="confirm" autoComplete="off" className="min-h-10 rounded-xl border border-line bg-canvas px-3 font-mono" />
          </label>
          <button type="submit" className="inline-flex min-h-10 items-center rounded-full bg-red-700 px-4 text-sm font-semibold text-white hover:bg-red-800">Delete</button>
        </form>
        {sp.delete === 'mismatch' && <p role="alert" className="text-sm font-medium text-red-700">The name did not match. Nothing was deleted.</p>}
      </section>
    </main>
  )
}
