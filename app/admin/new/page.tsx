import type { Metadata } from 'next'
import Link from 'next/link'
import { CompanyForm } from '@/components/pilot/CompanyForm'
import { saveCompanyAction, uploadImageAction } from '../actions'

// New pilot company (ADR 0015, step 4). Behind the demo password (proxy.ts).
export const metadata: Metadata = { title: 'New company · Finde admin' }

export default function NewCompany() {
  return (
    <main id="main" className="mx-auto flex max-w-2xl flex-col gap-6 px-5 pt-10">
      <div>
        <Link href="/admin" className="text-sm text-ink-secondary hover:underline">← Pilot companies</Link>
        <h1 className="mt-2 font-display text-3xl font-bold">New company</h1>
        <p className="mt-1 text-sm text-ink-secondary">
          Saving creates the subdomain, one QR code per product, the product pages with a feedback form, and the dashboard link.
        </p>
      </div>
      <CompanyForm mode="new" action={saveCompanyAction} uploadAction={uploadImageAction} />
    </main>
  )
}
