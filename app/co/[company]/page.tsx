import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { hostCompanyId, pilotCompany, pilotProducts } from '@/lib/pilotCompany'

// A pilot company's home page (ADR 0015, step 3). Reached only through the proxy, which rewrites
// "/" on <company>.<pilot domain> to /co/<company>. Opened any other way, it answers 404.
export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ company: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { company } = await params
  const c = (await hostCompanyId()) === company ? await pilotCompany(company) : null
  return { title: c ? `${c.name} · Finde` : 'Finde' }
}

export default async function CompanyHome({ params }: Props) {
  const { company } = await params
  if ((await hostCompanyId()) !== company) notFound()
  const c = await pilotCompany(company)
  if (!c) notFound()
  const products = c.status === 'active' ? await pilotProducts(c.id) : []

  return (
    <main id="main" className="mx-auto flex max-w-2xl flex-col gap-6 px-6 py-12" style={c.brand_color ? { ['--company' as string]: c.brand_color } : undefined}>
      <header className="flex items-center gap-4">
        {c.logo_path && (
          // eslint-disable-next-line @next/next/no-img-element -- local file from public/companies, any format
          <img src={c.logo_path} alt="" width={56} height={56} className="h-14 w-14 rounded-lg object-contain" />
        )}
        <div>
          <h1 className="font-display text-2xl font-bold" data-testid="company-name">{c.name}</h1>
          {c.website && (
            <a href={c.website} rel="noopener" className="text-sm text-ink-secondary underline underline-offset-2">
              {new URL(c.website).hostname}
            </a>
          )}
        </div>
      </header>

      {c.status !== 'active' ? (
        <p className="text-ink-secondary">This pilot is paused.</p>
      ) : (
        <ul className="flex flex-col gap-3" data-testid="company-products">
          {products.map((p) => (
            <li key={p.id}>
              <a href={`/p/${p.id}`} className="flex items-center gap-4 rounded-2xl border border-line bg-surface p-3 pr-5 hover:border-[var(--company,var(--color-green))]">
                {p.image_path ? (
                  // eslint-disable-next-line @next/next/no-img-element -- storage URL
                  <img src={p.image_path} alt="" className="h-16 w-16 rounded-xl object-cover" />
                ) : (
                  <span className="h-16 w-16 rounded-xl bg-canvas" />
                )}
                <span>
                  <span className="block font-semibold">{p.name}</span>
                  {p.format && <span className="text-sm text-ink-secondary">{p.format}</span>}
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}
