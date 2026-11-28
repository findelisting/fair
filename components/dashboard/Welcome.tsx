import Link from 'next/link'
import { ArrowRight, Plug, QrCode, ShieldCheck } from 'lucide-react'
import { DATA_SOURCES, NEVER_RECORDED, SCAN_FIELDS } from '@/lib/dataSources'
import { DemoStateForm } from './DemoStateForm'

// Welcome screen (ADR 0013, decision 3): one screen before the dashboard, in place of a multi-step tour.
// It says what a scan records, what is never recorded, and what fairafric can connect.
export function Welcome({ next, seen }: { next: string; seen: boolean }) {
  const connectable = DATA_SOURCES.filter((s) => s.id !== 'qr-scans' && s.id !== 'feedback')
  return (
    <main id="main" data-testid="welcome" className="mx-auto flex max-w-[1100px] flex-col gap-8 px-4 py-10 sm:px-6">
      <header className="flex flex-col gap-3">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-green">Finde × fairafric</p>
        <h1 className="font-display text-3xl font-extrabold tracking-tight md:text-4xl">One place for what your packs tell you</h1>
        <p className="max-w-2xl text-ink-secondary">
          Finde collects two kinds of data. The QR codes on pack collect scans and feedback from the first day. Your own systems, such as the website or the shop, add more once you connect them.
        </p>
      </header>

      <div className="grid gap-4 md:grid-cols-3">
        <section className="flex flex-col gap-3 rounded-2xl bg-surface p-5 ring-1 ring-line">
          <h2 className="flex items-center gap-2 font-display text-lg font-bold">
            <QrCode aria-hidden className="h-5 w-5 text-green" />
            What a scan records
          </h2>
          <p className="text-sm text-ink-secondary">Collected by Finde, live from day one.</p>
          <dl className="flex flex-col gap-2 text-sm">
            {SCAN_FIELDS.map((f) => (
              <div key={f.label}>
                <dt className="font-semibold">{f.label}</dt>
                <dd className="text-ink-tertiary">{f.note}</dd>
              </div>
            ))}
          </dl>
          <p className="text-sm text-ink-secondary">The feedback form adds a rating, a taste note and optional free text, per bar, campaign and market.</p>
        </section>

        <section className="flex flex-col gap-3 rounded-2xl bg-surface p-5 ring-1 ring-line">
          <h2 className="flex items-center gap-2 font-display text-lg font-bold">
            <ShieldCheck aria-hidden className="h-5 w-5 text-green" />
            What we never record
          </h2>
          <p className="text-sm text-ink-secondary">No accounts, no profiles, no tracking of shoppers.</p>
          <ul className="flex flex-col gap-2 text-sm">
            {NEVER_RECORDED.map((n) => (
              <li key={n} className="flex gap-2">
                <span aria-hidden className="text-ink-tertiary">×</span>
                {n}
              </li>
            ))}
          </ul>
        </section>

        <section className="flex flex-col gap-3 rounded-2xl bg-surface p-5 ring-1 ring-line">
          <h2 className="flex items-center gap-2 font-display text-lg font-bold">
            <Plug aria-hidden className="h-5 w-5 text-green" />
            What you can connect
          </h2>
          <p className="text-sm text-ink-secondary">Read-only, aggregated numbers per bar, campaign and market. Shown greyed out until connected.</p>
          <ul className="flex flex-col gap-2 text-sm">
            {connectable.map((s) => (
              <li key={s.id}>
                <span className="font-semibold">{s.name}</span>
                <span className="block text-ink-tertiary">{s.adds}</span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-ink-tertiary">In this demo only the website can be connected, with generated numbers.</p>
        </section>
      </div>

      <div className="flex flex-wrap items-center gap-4">
        {seen ? (
          <Link
            href={next}
            data-testid="welcome-continue"
            className="inline-flex min-h-12 items-center gap-2 rounded-full bg-green px-6 font-semibold text-white transition-colors hover:bg-green-deep"
          >
            Back to the dashboard
            <ArrowRight aria-hidden className="h-4 w-4" />
          </Link>
        ) : (
          <DemoStateForm
            action="welcome-done"
            next={next}
            testId="welcome-continue"
            className="inline-flex min-h-12 items-center gap-2 rounded-full bg-green px-6 font-semibold text-white transition-colors hover:bg-green-deep"
          >
            Open the dashboard
            <ArrowRight aria-hidden className="h-4 w-4" />
          </DemoStateForm>
        )}
        <p className="text-sm text-ink-tertiary">You can open this page again with “About the data” in the top bar.</p>
      </div>
    </main>
  )
}
