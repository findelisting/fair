import { cookies } from 'next/headers'
import { ArrowRight, Lock, Plug, QrCode } from 'lucide-react'
import { AgentPanel } from '@/components/AgentPanel'
import { CompetitorPanel } from '@/components/CompetitorPanel'
import { DataSourcesPanel, DataSourcesSummary } from '@/components/DataSourcesPanel'
import { ConfidenceKey } from '@/components/EvidenceLegend'
import { HypothesesPanel } from '@/components/HypothesesPanel'
import { PackagingPanel } from '@/components/PackagingPanel'
import { DashboardLive } from '@/components/dashboard/DashboardLive'
import { FilterBar, type Option } from '@/components/dashboard/FilterBar'
import { InsightCheck } from '@/components/dashboard/InsightCheck'
import { FeedbackCard, LiveStatus, Overview, PageViewsCard, ScansCard, WebCard } from '@/components/dashboard/LivePanels'
import { Reveal } from '@/components/dashboard/Reveal'
import { OpenSourcesButton, SourcesDrawer } from '@/components/dashboard/SourcesDrawer'
import { TopBar, type SectionLink } from '@/components/dashboard/TopBar'
import { seedPayload } from '@/lib/catalog'
import { Welcome } from '@/components/dashboard/Welcome'
import { dashboardQuery, filterChips, insightCardId, optionsWithScans, pageQuery, parseDashboardParams, type DashboardSummary } from '@/lib/dashboard'
import { DATA_SOURCES, PILOT_TILE_LABEL } from '@/lib/dataSources'
import { STATE_COOKIE, readState, stateOf } from '@/lib/demoState'
import { gateConfig } from '@/lib/session'
import { getDashboard } from '@/lib/dashboardData'
import { insightsFor, packagingFor } from '@/lib/insights'
import { COLLECTION_QUESTIONS, type QuestionId } from '@/lib/agent'

// Dashboard (slice 4, ADR 0007; redesigned in ADR 0012). Behind the demo password (proxy.ts).
// The server renders every row with the first numbers filled in; DashboardLive refreshes them every 5 s
// and keeps them when a filter changes, so they move from the old value to the new one.
export const dynamic = 'force-dynamic'

type SP = Promise<Record<string, string | string[] | undefined>>

async function safeSummary(p: Parameters<typeof getDashboard>[0], what: string): Promise<DashboardSummary | null> {
  try {
    return await getDashboard(p)
  } catch (e) {
    // The page still renders; the cards show skeletons and "Reconnecting", and the poller fills them in.
    console.error(`[dashboard] ${what} reason=db: ${(e instanceof Error ? e.message : String(e)).slice(0, 200)}`)
    return null
  }
}

export default async function Dashboard({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams
  const params = parseDashboardParams(sp)
  const query = dashboardQuery(params)
  const filtered = Boolean(params.market || params.campaign)

  // Demo screen state (ADR 0013, decision 1): anything that does not verify means welcome screen, website locked.
  const state = stateOf(await readState((await cookies()).get(STATE_COOKIE)?.value, gateConfig()?.secret))
  const ask = typeof sp.ask === 'string' ? `&ask=${encodeURIComponent(sp.ask)}` : ''
  const here = `/dashboard?${pageQuery(params)}${ask}`
  if (!state.welcomeSeen || sp.intro === '1') return <Welcome next={here} seen={state.welcomeSeen} />
  const qrOnly = params.src === 'qr'

  // The unfiltered summary says which markets and campaigns have scans for this bar (ADR 0012, decision 3).
  const [initial, unfiltered] = await Promise.all([
    safeSummary(params, 'initial'),
    filtered ? safeSummary({ ...params, market: null, campaign: null }, 'options') : Promise.resolve(null),
  ])
  const withScans = (filtered ? unfiltered : initial) ? optionsWithScans((filtered ? unfiltered : initial)!) : null

  const isProduct = params.view === 'product'
  const bars: Option[] = isProduct
    ? seedPayload.skus.map((s) => ({ value: s.id, label: s.name }))
    : seedPayload.collections.map((c) => ({ value: c.id, label: c.name }))
  const markets: Option[] = seedPayload.markets.map((m) => ({ value: m.code, label: m.name, disabled: withScans ? !withScans.markets.has(m.code) : false }))
  const campaigns: Option[] = seedPayload.campaigns.map((c) => ({ value: c.id, label: c.name, disabled: withScans ? !withScans.campaigns.has(c.id) : false }))

  const insights = insightsFor(params.id)
  const hasIdeas = isProduct && (insights.products.length > 0 || insights.hypotheses.length > 0 || packagingFor(params.id).length > 0)
  // Agent question links keep the dashboard's own view and filters (ADR 0006 handover).
  const hrefFor = (id: QuestionId) => `/dashboard?${pageQuery(params)}&ask=${id}`

  const sections: SectionLink[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'qr-data', label: 'QR data' },
    ...(qrOnly ? [] : [{ id: 'connected', label: 'Connected' }]),
    { id: 'agent', label: 'Agent' },
    ...(hasIdeas ? [{ id: 'ideas', label: 'Ideas' }] : []),
    { id: 'sources', label: 'Sources' },
  ]

  return (
    <DashboardLive
      query={query}
      view={params.view}
      initial={initial}
      collectionId={isProduct ? undefined : params.id}
      webConnected={state.webConnected}
      src={params.src ?? 'all'}
      here={here}
    >
      <main id="main" className="mx-auto flex max-w-[1200px] flex-col gap-6 px-4 pb-10 sm:px-6">
        <TopBar sections={sections} />

        <div className="flex flex-col gap-3">
          <FilterBar
            view={params.view}
            id={params.id}
            market={params.market}
            campaign={params.campaign}
            src={params.src ?? 'all'}
            barLabel={isProduct ? 'Bar' : 'Collection'}
            bars={bars}
            markets={markets}
            campaigns={campaigns}
            chips={filterChips(params)}
          />
          <SourceMap webConnected={state.webConnected} />
          <LiveStatus />
          <ConfidenceKey />
        </div>

        <Reveal id="overview" index={0} label="Overview">
          <Overview />
        </Reveal>

        {/* Rows by origin (ADR 0013, decision 4): what the QR codes collect, then what needs a connection. */}
        <section id="qr-data" data-testid="row-qr" aria-labelledby="row-qr-title" className="flex scroll-mt-40 flex-col gap-4">
          <RowHeader
            id="row-qr-title"
            icon={<QrCode aria-hidden className="h-5 w-5 text-green" />}
            title="From your QR codes"
            tag="Collected by Finde"
            note="Counted when someone scans a code on pack, opens a Finde page or answers the feedback form. Live from day one."
          />
          <div className="grid items-start gap-4 md:grid-cols-2">
            <Reveal id="scans" index={1} label="Scans">
              <ScansCard />
            </Reveal>
            <Reveal id="feedback" index={2} label="Feedback">
              <FeedbackCard />
            </Reveal>
          </div>
          <Reveal index={3} id="page-views" label="Page views">
            <PageViewsCard />
          </Reveal>
        </section>

        {!qrOnly && (
          <section id="connected" data-testid="row-connected" aria-labelledby="row-connected-title" className="flex scroll-mt-40 flex-col gap-4">
            <RowHeader
              id="row-connected-title"
              icon={<Plug aria-hidden className="h-5 w-5 text-green" />}
              title="Connected sources"
              tag={state.webConnected ? `1 of ${CONNECTABLE} connected (demo)` : 'Not connected yet'}
              note="Comes from fairafric’s own systems once connected: read-only, aggregated per bar, campaign and market."
            />
            <div className="grid items-start gap-4 md:grid-cols-2">
              <Reveal id="website" index={4} label="Website">
                <WebCard />
              </Reveal>
              <PilotTiles />
            </div>
          </section>
        )}

        <Reveal id="agent" index={5} label="Product agent">
          <AgentPanel
            ask={sp.ask}
            hrefFor={hrefFor}
            questionIds={isProduct ? undefined : COLLECTION_QUESTIONS}
            filtersActive={filtered}
            access={{ state, settingsOpen: sp.agent === 'settings', here }}
          />
        </Reveal>

        {hasIdeas && (
          <Reveal id="ideas" index={6} label="Ideas and market context" className="flex flex-col gap-4">
            <h2 className="font-display text-xl font-bold">Ideas and market context</h2>
            <div className="grid items-start gap-6 lg:grid-cols-3">
              <div className="flex flex-col gap-6 lg:col-span-2">
                <HypothesesPanel sku={params.id} />
                <PackagingPanel sku={params.id} />
              </div>
              {insights.products.length > 0 && <CompetitorPanel sku={params.id} />}
            </div>
            <InsightCheck cardId={insightCardId('insights', params.id)} className="rounded-full bg-surface px-4 py-1 ring-1 ring-line self-start" />
          </Reveal>
        )}

        <Reveal id="sources" index={7} label="Data sources">
          <DataSourcesSummary>
            <OpenSourcesButton className="inline-flex min-h-10 items-center gap-1.5 rounded-full px-4 text-sm font-semibold text-green-deep ring-1 ring-inset ring-line hover:bg-canvas">
              See all data sources
              <ArrowRight aria-hidden className="h-4 w-4" />
            </OpenSourcesButton>
          </DataSourcesSummary>
        </Reveal>
      </main>

      <SourcesDrawer>
        <DataSourcesPanel />
      </SourcesDrawer>
    </DashboardLive>
  )
}

const CONNECTABLE = DATA_SOURCES.filter((s) => s.status !== 'live').length

/** One line under the filters: which sources feed this page now (ADR 0013, decision 4). */
function SourceMap({ webConnected }: { webConnected: boolean }) {
  const pilot = DATA_SOURCES.filter((s) => s.status === 'available').length
  const dot = (on: boolean) => <span aria-hidden className={`h-2 w-2 rounded-full ${on ? 'bg-series-live' : 'border border-ink-tertiary'}`} />
  return (
    <ul data-testid="source-map" aria-label="Data sources on this page" className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-secondary">
      <li className="flex items-center gap-1.5">{dot(true)}QR scans: live</li>
      <li className="flex items-center gap-1.5">{dot(true)}Feedback form: live</li>
      <li data-testid="source-map-web" className="flex items-center gap-1.5">
        {dot(webConnected)}Website: {webConnected ? 'connected (demo, synthetic)' : 'not connected'}
      </li>
      <li className="flex items-center gap-1.5 text-ink-tertiary">{dot(false)}{pilot} more in a pilot</li>
    </ul>
  )
}

function RowHeader({ id, icon, title, tag, note }: { id: string; icon: React.ReactNode; title: string; tag: string; note: string }) {
  return (
    <header className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id={id} className="flex items-center gap-2 font-display text-xl font-bold">
          {icon}
          {title}
        </h2>
        <span className="rounded-full bg-surface px-2.5 py-0.5 text-xs font-semibold text-ink-secondary ring-1 ring-inset ring-line">{tag}</span>
      </div>
      <p className="max-w-3xl text-sm text-ink-secondary">{note}</p>
    </header>
  )
}

/** Sources a pilot could add (ADR 0013, decision 5). Greyed out; none can be connected in the demo. */
function PilotTiles() {
  const pilot = DATA_SOURCES.filter((s) => s.status === 'available')
  return (
    <section data-testid="pilot-tiles" aria-label="Available in a pilot" className="rounded-2xl bg-surface/60 p-5 ring-1 ring-line md:p-6">
      <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-tertiary">{PILOT_TILE_LABEL}</h3>
      <ul className="mt-3 grid gap-2 sm:grid-cols-2">
        {pilot.map((s) => (
          <li key={s.id} data-testid="pilot-tile" title={s.adds} className="flex flex-col gap-0.5 rounded-xl border border-dashed border-line bg-canvas/60 px-3 py-2">
            <span className="flex items-center gap-1.5 text-sm font-semibold text-ink-secondary">
              <Lock aria-hidden className="h-3.5 w-3.5 text-ink-tertiary" />
              {s.name}
            </span>
            <span className="text-xs text-ink-tertiary">{s.adds}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-ink-tertiary">Ask for any of these under Data sources.</p>
    </section>
  )
}
