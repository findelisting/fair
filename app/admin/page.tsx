import type { Metadata } from 'next'
import Link from 'next/link'
import { Plus } from 'lucide-react'
import { companyHost, listCompanies } from '@/lib/pilotAdmin'

// Pilot admin: every pilot company (ADR 0015, step 4). Behind the demo password (proxy.ts).
export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Pilot companies · Finde admin' }

type SP = Promise<Record<string, string | string[] | undefined>>

export default async function AdminHome({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams
  const companies = await listCompanies()

  return (
    <main id="main" className="mx-auto flex max-w-4xl flex-col gap-6 px-5 py-10">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-green">Finde admin</p>
          <h1 className="font-display text-3xl font-bold">Pilot companies</h1>
          <p className="mt-1 text-sm text-ink-secondary">Each company gets its own subdomain, QR codes and dashboard. Real data only.</p>
        </div>
        <Link href="/admin/new" data-testid="new-company" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-green px-5 font-semibold text-white hover:bg-green-deep">
          <Plus aria-hidden className="h-4 w-4" /> New company
        </Link>
      </header>

      {sp.deleted && <p role="status" className="rounded-xl bg-surface px-4 py-3 text-sm ring-1 ring-inset ring-line">Company deleted, with all its data.</p>}

      {companies.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line px-6 py-14 text-center">
          <p className="font-semibold">No pilot companies yet.</p>
          <p className="mt-1 text-sm text-ink-secondary">Click New company to set up the first one.</p>
        </div>
      ) : (
        <ul className="flex flex-col gap-3" data-testid="company-list">
          {companies.map((c) => (
            <li key={c.id}>
              <Link href={`/admin/${c.id}`} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-surface px-5 py-4 ring-1 ring-inset ring-line hover:ring-green">
                <span>
                  <span className="block font-semibold">{c.name}</span>
                  <span className="text-sm text-ink-secondary">{companyHost(c.id)}</span>
                </span>
                <span className="flex items-center gap-4 text-sm text-ink-secondary">
                  <span>{c.products} product{c.products === 1 ? '' : 's'}</span>
                  <span>{c.scans} scan{c.scans === 1 ? '' : 's'}</span>
                  {c.status !== 'active' && <span className="rounded-full bg-canvas px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ring-line">Paused</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}
