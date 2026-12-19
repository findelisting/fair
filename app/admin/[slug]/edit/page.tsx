import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { CompanyForm } from '@/components/pilot/CompanyForm'
import { loadCompany } from '@/lib/pilotAdmin'
import { saveCompanyAction, uploadImageAction } from '../../actions'

// Edit a pilot company (ADR 0015, step 4). Products keep their ids, so printed codes keep working.
export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Edit company · Finde admin' }

export default async function EditCompany({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const c = await loadCompany(slug)
  if (!c) notFound()
  return (
    <main id="main" className="mx-auto flex max-w-2xl flex-col gap-6 px-5 pt-10">
      <div>
        <Link href={`/admin/${c.id}`} className="text-sm text-ink-secondary hover:underline">← {c.name}</Link>
        <h1 className="mt-2 font-display text-3xl font-bold">Edit {c.name}</h1>
        <p className="mt-1 text-sm text-ink-secondary">A removed product&apos;s QR code stops working. Its scans stay in the dashboard data.</p>
      </div>
      <CompanyForm
        mode="edit"
        action={saveCompanyAction}
        uploadAction={uploadImageAction}
        initial={{
          slug: c.id, name: c.name, website: c.website, brandColor: c.brandColor ?? '#0F6E56', market: c.market, logoUrl: c.logoUrl,
          flowSteps: c.flowSteps, videoUrl: c.videoUrl ?? '',
          products: c.products.map((p) => ({
            id: p.id, name: p.name, description: p.description, format: p.format, link: p.link, imageUrl: p.imageUrl,
            brand: p.brand, variant: p.variant, category: p.category, gtin: p.gtin, published: p.published,
            gallery: p.gallery, links: p.links,
          })),
        }}
      />
    </main>
  )
}
