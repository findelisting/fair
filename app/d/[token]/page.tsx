import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { AutoRefresh } from '@/components/pilot/AutoRefresh'
import { AgentTab, ConnectedTab, IdeasTab, OverviewTab, QrDataTab, SourcesTab } from '@/components/pilot/DashboardTabs'
import { companyForDashboard, pilotRows } from '@/lib/pilotCompany'
import { computePilotStats } from '@/lib/pilotStats'
import { campaignId } from '@/lib/companyConfig'

// A pilot company's dashboard (ADR 0015, step 3). No password: the random token in the link is the key.
// The token must match the company of the host, so one company's link never opens on another's subdomain.
// A wrong, malformed or foreign token answers 404, the same as a page that does not exist.
// The proxy adds Referrer-Policy: no-referrer and Cache-Control: no-store for /d/.
//
// Step 6: every tab shows the company's own live rows (lib/pilotStats.ts), and stays empty until they arrive.
// The page refreshes every 5 seconds, so a scan shows within seconds.
export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Dashboard · Finde pilot',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
}

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'qr-data', label: 'QR data' },
  { id: 'connected', label: 'Connected' },
  { id: 'agent', label: 'Agent' },
  { id: 'ideas', label: 'Ideas' },
  { id: 'sources', label: 'Sources' },
] as const

type Props = { params: Promise<{ token: string }> }

export default async function PilotDashboard({ params }: Props) {
  const { token } = await params
  const company = await companyForDashboard(token)
  if (!company) notFound()
  const rows = await pilotRows(company.id)
  const stats = computePilotStats(rows)
  const contactEmail = process.env.PILOT_CONTACT_EMAIL?.trim() || null

  return (
    <main id="main" className="mx-auto flex max-w-[1200px] flex-col gap-6 px-4 py-8 sm:px-6">
      <AutoRefresh />
      <header className="flex flex-wrap items-center gap-4">
        {company.logo_path && (
          // eslint-disable-next-line @next/next/no-img-element -- local file from public/companies, any format
          <img src={company.logo_path} alt="" width={48} height={48} className="h-12 w-12 rounded-lg object-contain" />
        )}
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-green">Finde pilot dashboard</p>
          <h1 className="font-display text-2xl font-bold" data-testid="dashboard-company">{company.name}</h1>
        </div>
        {company.status !== 'active' && (
          <span className="rounded-full bg-canvas px-3 py-1 text-xs font-semibold ring-1 ring-inset ring-line">Pilot paused</span>
        )}
      </header>

      <nav aria-label="Dashboard sections" className="sticky top-10 z-40 -mx-4 overflow-x-auto bg-canvas/90 px-4 py-2 backdrop-blur sm:-mx-6 sm:px-6">
        <ul className="flex gap-2" data-testid="dashboard-tabs">
          {TABS.map((t) => (
            <li key={t.id}>
              <a href={`#${t.id}`} className="block whitespace-nowrap rounded-full bg-surface px-4 py-1.5 text-sm font-semibold ring-1 ring-inset ring-line hover:ring-green">
                {t.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      {TABS.map((t) => (
        <section key={t.id} id={t.id} aria-labelledby={`${t.id}-title`} className="flex scroll-mt-28 flex-col gap-3 rounded-2xl bg-surface p-5 ring-1 ring-inset ring-line">
          <h2 id={`${t.id}-title`} className="font-display text-lg font-bold">{t.label}</h2>
          {t.id === 'overview' && <OverviewTab stats={stats} />}
          {t.id === 'qr-data' && <QrDataTab stats={stats} />}
          {t.id === 'connected' && (
            <ConnectedTab website={company.website} campaign={campaignId(company.id)} sku={rows.products[0]?.id ?? null} contactEmail={contactEmail} />
          )}
          {t.id === 'agent' && <AgentTab stats={stats} />}
          {t.id === 'ideas' && <IdeasTab stats={stats} />}
          {t.id === 'sources' && <SourcesTab stats={stats} />}
        </section>
      ))}
    </main>
  )
}
