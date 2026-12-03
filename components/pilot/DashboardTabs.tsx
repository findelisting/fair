import { Lightbulb, MessageSquareQuote, Star } from 'lucide-react'
import { EmptyState } from '@/components/EmptyState'
import { withUtm } from '@/lib/utm'
import { AGENT_MIN_SCANS, type Count, type PilotStats, type SourceInfo } from '@/lib/pilotStats'

// The six tabs of a pilot company's dashboard (ADR 0015, step 6). Real rows only; empty until they arrive.

const fmt = (ts: string) => new Date(ts).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }) + ' UTC'
const fmtDay = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })

function Tile({ label, value, sub, testId }: { label: string; value: string; sub?: string; testId: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-xl bg-canvas p-4 ring-1 ring-inset ring-line" data-testid={testId}>
      <span className="text-xs font-semibold uppercase tracking-wider text-ink-tertiary">{label}</span>
      <span className="font-display text-3xl font-bold tabular-nums">{value}</span>
      {sub && <span className="text-xs text-ink-secondary">{sub}</span>}
    </div>
  )
}

function Heading({ children }: { children: React.ReactNode }) {
  return <h3 className="text-sm font-semibold text-ink-secondary">{children}</h3>
}

/** Horizontal bars with the number written next to each, so nothing depends on reading the bar length. */
function BarList({ items, testId, empty }: { items: Count[]; testId: string; empty: string }) {
  if (!items.length) return <p className="text-sm text-ink-tertiary">{empty}</p>
  const max = Math.max(...items.map((i) => i.count))
  return (
    <ul className="flex flex-col gap-2" data-testid={testId}>
      {items.slice(0, 10).map((i) => (
        <li key={i.key} className="grid grid-cols-[minmax(0,10rem)_1fr_auto] items-center gap-3 text-sm">
          <span className="truncate" title={i.label}>{i.label}</span>
          <span className="h-2.5 rounded-full bg-canvas">
            <span className="block h-full rounded-full bg-green" style={{ width: `${Math.max(4, (i.count / max) * 100)}%` }} />
          </span>
          <span className="tabular-nums font-semibold">{i.count}</span>
        </li>
      ))}
    </ul>
  )
}

function DailyScans({ days }: { days: PilotStats['days'] }) {
  const max = Math.max(1, ...days.map((d) => d.scans))
  return (
    <figure className="flex flex-col gap-2">
      <figcaption className="text-sm font-semibold text-ink-secondary">Scans per day, last {days.length} days (UTC)</figcaption>
      <div className="flex h-28 items-end gap-[3px]" data-testid="daily-scans">
        {days.map((d) => (
          <div key={d.day} className="group relative flex h-full flex-1 items-end" title={`${fmtDay(d.day)}: ${d.scans} scan${d.scans === 1 ? '' : 's'}`}>
            <span className={`block w-full rounded-t-sm ${d.scans ? 'bg-green' : 'bg-line'}`} style={{ height: d.scans ? `${Math.max(6, (d.scans / max) * 100)}%` : '2px' }} />
          </div>
        ))}
      </div>
      <div className="flex justify-between text-xs text-ink-tertiary">
        <span>{fmtDay(days[0].day)}</span>
        <span>busiest day: {Math.max(0, ...days.map((d) => d.scans))}</span>
        <span>{fmtDay(days[days.length - 1].day)}</span>
      </div>
      <table className="sr-only">
        <caption>Scans per day</caption>
        <tbody>{days.filter((d) => d.scans).map((d) => <tr key={d.day}><th>{d.day}</th><td>{d.scans}</td></tr>)}</tbody>
      </table>
    </figure>
  )
}

function Stars({ n }: { n: number }) {
  return (
    <span className="inline-flex" aria-label={`${n} of 5 stars`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} aria-hidden className={`h-3.5 w-3.5 ${i <= n ? 'fill-gold text-gold' : 'text-line'}`} />
      ))}
    </span>
  )
}

function SourceLine({ sources }: { sources: SourceInfo[] }) {
  return (
    <ul className="flex flex-col gap-0.5 text-xs text-ink-tertiary" data-testid="agent-sources">
      {sources.map((s) => (
        <li key={s.id}>
          Source: {s.label}, {s.rows} row{s.rows === 1 ? '' : 's'}
          {s.first && s.last && <>, {fmt(s.first)} to {fmt(s.last)}</>}
        </li>
      ))}
    </ul>
  )
}

export function OverviewTab({ stats }: { stats: PilotStats }) {
  const t = stats.totals
  if (!t.scans && !t.feedback && !t.clicks) {
    return <EmptyState title="Waiting for your first scan" hint="Scan one of your codes with a phone. It shows here within a few seconds." />
  }
  const last = stats.sources[0].last
  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile testId="scan-total" label="Scans" value={String(t.scans)} sub={last ? `latest ${fmt(last)}` : undefined} />
        <Tile testId="feedback-total" label="Feedback answers" value={String(t.feedback)} sub={t.comments ? `${t.comments} with a comment` : undefined} />
        <Tile testId="rating-avg" label="Average rating" value={t.avgRating === null ? '–' : `${t.avgRating} / 5`} />
        <Tile testId="click-total" label="Website clicks" value={String(t.clicks)} sub="from your Finde product pages" />
      </div>
      <DailyScans days={stats.days} />
      <div className="flex flex-col gap-2">
        <Heading>Products</Heading>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[32rem] text-left text-sm" data-testid="product-table">
            <thead className="text-xs uppercase tracking-wider text-ink-tertiary">
              <tr><th className="py-2 font-semibold">Product</th><th className="font-semibold">Scans</th><th className="font-semibold">Ratings</th><th className="font-semibold">Average</th><th className="font-semibold">Website clicks</th></tr>
            </thead>
            <tbody>
              {stats.products.map((p) => (
                <tr key={p.id} className="border-t border-line">
                  <td className="py-2 pr-3 font-medium">{p.name}</td>
                  <td className="tabular-nums">{p.scans}</td>
                  <td className="tabular-nums">{p.ratings}</td>
                  <td className="tabular-nums">{p.avgRating === null ? '–' : `${p.avgRating} / 5`}</td>
                  <td className="tabular-nums">{p.clicks}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

export function QrDataTab({ stats }: { stats: PilotStats }) {
  const t = stats.totals
  if (!t.scans && !t.feedback) return <EmptyState title="No scans yet" hint="Scans per product, country, city and device appear here, with the comments people leave." />
  const productCounts: Count[] = stats.products.filter((p) => p.scans).map((p) => ({ key: p.id, label: p.name, count: p.scans }))
  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-6 md:grid-cols-2">
        <div className="flex flex-col gap-2"><Heading>Scans per product</Heading><BarList testId="scans-by-product" items={productCounts} empty="No scans yet." /></div>
        <div className="flex flex-col gap-2"><Heading>Device</Heading><BarList testId="scans-by-device" items={stats.devices} empty="No scans yet." /></div>
        <div className="flex flex-col gap-2"><Heading>Country</Heading><BarList testId="scans-by-country" items={stats.countries} empty="No country known yet." /></div>
        <div className="flex flex-col gap-2"><Heading>City</Heading><BarList testId="scans-by-city" items={stats.cities} empty="No city known yet." /></div>
      </div>
      <p className="text-xs text-ink-tertiary">Country and city come from the network the phone uses, so they are approximate. Finde stores no IP address.</p>

      <div className="flex flex-col gap-2">
        <Heading>Star ratings</Heading>
        {t.feedback ? (
          <BarList testId="stars" items={stats.stars.map((s) => ({ key: String(s.stars), label: `${s.stars} star${s.stars === 1 ? '' : 's'}`, count: s.count }))} empty="" />
        ) : <p className="text-sm text-ink-tertiary">No ratings yet.</p>}
      </div>

      <div className="flex flex-col gap-2">
        <Heading>Comments</Heading>
        {stats.comments.length ? (
          <ul className="flex flex-col gap-2" data-testid="comments">
            {stats.comments.map((c, i) => (
              <li key={i} className="flex flex-col gap-1 rounded-xl bg-canvas p-3 ring-1 ring-inset ring-line">
                <span className="flex flex-wrap items-center gap-2 text-xs text-ink-tertiary">
                  <MessageSquareQuote aria-hidden className="h-3.5 w-3.5" /> {c.product} · <Stars n={c.rating} /> · {fmt(c.ts)}
                </span>
                <p className="text-sm">{c.text}</p>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-ink-tertiary">No comments yet. Comments are optional, so many answers have only stars.</p>}
      </div>
    </div>
  )
}

export function ConnectedTab({ website, campaign, sku, contactEmail }: { website: string | null; campaign: string; sku: string | null; contactEmail: string | null }) {
  const example = website ? withUtm(website, campaign, sku ?? 'product') : null
  return (
    <div className="flex flex-col gap-4 text-sm">
      <p className="text-ink-secondary">
        Nothing is connected to your systems. Instead, every link from a Finde product page to your website carries tags,
        so your own web analytics (Google Analytics, Plausible, Matomo and others) can show this traffic without any setup.
      </p>
      {example && (
        <div className="flex flex-col gap-1">
          <Heading>Your links look like this</Heading>
          <code className="break-all rounded-lg bg-canvas px-3 py-2 text-xs ring-1 ring-inset ring-line" data-testid="utm-example">{example}</code>
        </div>
      )}
      <div className="flex flex-col gap-1">
        <Heading>Where to find it</Heading>
        <ul className="list-disc pl-5 text-ink-secondary">
          <li>Google Analytics 4: Reports, Acquisition, Traffic acquisition. Look for source / medium <strong>finde / qr</strong>.</li>
          <li>Plausible: Sources, then UTM Sources. Look for <strong>finde</strong>.</li>
          <li><strong>utm_content</strong> names the product, <strong>utm_campaign</strong> the code&apos;s campaign.</li>
        </ul>
      </div>
      {contactEmail ? (
        <a
          href={`mailto:${contactEmail}?subject=${encodeURIComponent('Finde pilot: connect our analytics')}`}
          className="w-fit rounded-full bg-green px-4 py-2 font-semibold text-white hover:brightness-110"
          data-testid="request-connector"
        >
          Request a connector
        </a>
      ) : (
        <p className="text-ink-secondary">Want your shop or analytics data next to the scans? Ask your Finde contact.</p>
      )}
    </div>
  )
}

export function AgentTab({ stats }: { stats: PilotStats }) {
  const a = stats.agent
  if (!a.ready) {
    return (
      <EmptyState
        title="Not enough data yet"
        hint={`The agent answers once your codes have ${AGENT_MIN_SCANS} scans. ${a.needed} more to go.`}
      />
    )
  }
  return (
    <div className="flex flex-col gap-3" data-testid="agent-answers">
      <p className="text-xs text-ink-tertiary">Answers are worked out from your own data by fixed rules, not by an AI model. Each one lists the data it used.</p>
      {a.answers.map((ans) => (
        <div key={ans.question} className="flex flex-col gap-2 rounded-xl bg-canvas p-4 ring-1 ring-inset ring-line">
          <p className="font-semibold">{ans.question}</p>
          <p className="text-sm">{ans.answer}</p>
          <SourceLine sources={ans.sources} />
        </div>
      ))}
    </div>
  )
}

export function IdeasTab({ stats }: { stats: PilotStats }) {
  if (!stats.ideas.length) return <EmptyState title="No ideas yet" hint="Ideas appear once there is enough feedback to base them on." />
  return (
    <ul className="flex flex-col gap-3" data-testid="ideas">
      {stats.ideas.map((idea) => (
        <li key={idea.text} className="flex gap-3 rounded-xl bg-canvas p-4 ring-1 ring-inset ring-line">
          <Lightbulb aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-gold" />
          <div className="flex flex-col gap-1">
            <span className="w-fit rounded-full bg-gold/15 px-2 py-0.5 text-xs font-semibold">Hypothesis, not validated</span>
            <p className="text-sm font-medium">{idea.text}</p>
            <p className="text-xs text-ink-tertiary">Based on: {idea.basis}</p>
          </div>
        </li>
      ))}
    </ul>
  )
}

export function SourcesTab({ stats }: { stats: PilotStats }) {
  return (
    <div className="flex flex-col gap-3">
      <table className="w-full text-left text-sm" data-testid="sources-table">
        <thead className="text-xs uppercase tracking-wider text-ink-tertiary">
          <tr><th className="py-2 font-semibold">Data</th><th className="font-semibold">Rows</th><th className="font-semibold">Last update</th></tr>
        </thead>
        <tbody>
          {stats.sources.map((s) => (
            <tr key={s.id} className="border-t border-line">
              <td className="py-2 pr-3 font-medium">{s.label}</td>
              <td className="tabular-nums">{s.rows}</td>
              <td>{s.last ? fmt(s.last) : 'none yet'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-xs text-ink-tertiary">
        Only real data from your QR codes. No synthetic data, no estimates. Scans by link-preview bots are not counted.
        Feedback stores no names or contact details; Finde stores no IP addresses.
      </p>
    </div>
  )
}
