import type { Metadata } from 'next'
import Image from 'next/image'
import { headers } from 'next/headers'
import { Fragment, type ReactNode } from 'react'
import {
  ArrowRight,
  Bot,
  Database,
  EyeOff,
  GitBranch,
  LayoutDashboard,
  MessageSquareHeart,
  Plug,
  QrCode,
  Search,
  ShieldCheck,
  Smartphone,
  Store,
  Target,
  Triangle,
} from 'lucide-react'
import { Deck, type DeckSlide } from '@/components/showcase/Deck'
import { LiveCounter } from '@/components/showcase/LiveCounter'
import { checkBaseUrl, codeUrl, qrSvg } from '@/lib/qrSheet'
import { CODE_SNIPPETS, type CodeSnippet } from '@/lib/showcaseCode'
import shopperPhone from '@/public/showcase/01-phone-product-dark-92.png'
import feedbackPhone from '@/public/showcase/05-phone-feedback-form-filled.png'
import dashboardShot from '@/public/showcase/10-dashboard-top.png'
import agentShot from '@/public/showcase/19-agent-top-packaging-at.png'

// Course showcase: a public slide deck that runs inside the app, so the live demo is one slide away.
// Not part of the sales demo flow (SPEC.md); the demo banner from the root layout still shows on top.
export const dynamic = 'force-dynamic'

export const metadata: Metadata = { title: 'Showcase · Finde × fairafric demo' }

const FEATURED_CODE = 'd92-at'

async function baseUrl(): Promise<string> {
  const configured = process.env.PUBLIC_BASE_URL
  if (configured && checkBaseUrl(configured) !== 'invalid') return configured
  const h = await headers()
  const host = h.get('host') ?? 'localhost:3000'
  const proto = h.get('x-forwarded-proto') ?? (host.startsWith('localhost') ? 'http' : 'https')
  return `${proto}://${host}`
}

export default async function ShowcasePage() {
  const base = await baseUrl()
  const scanUrl = codeUrl(base, FEATURED_CODE)
  const qr = await qrSvg(scanUrl)

  const slides: DeckSlide[] = [
    { id: 'title', section: 'Intro', node: <TitleSlide /> },
    { id: 'problem', section: 'The problem', node: <ProblemSlide /> },
    { id: 'constraints', section: 'The problem', node: <ConstraintsSlide /> },
    { id: 'solution', section: 'The solution', node: <SolutionSlide /> },
    { id: 'shopper', section: 'The solution', node: <ShopperSlide /> },
    { id: 'brand', section: 'The solution', node: <BrandSlide /> },
    { id: 'live', section: 'Live demo', node: <LiveSlide qr={qr} scanUrl={scanUrl} /> },
    { id: 'architecture', section: 'How it is built', node: <ArchitectureSlide /> },
    { id: 'tools', section: 'How it is built', node: <ToolsSlide /> },
    { id: 'process', section: 'How it is built', node: <ProcessSlide /> },
    ...CODE_SNIPPETS.map((s, n) => ({ id: `code-${n + 1}`, section: `Code ${n + 1} of ${CODE_SNIPPETS.length}`, node: <CodeSlide snippet={s} /> })),
    { id: 'results', section: 'Results', node: <ResultsSlide /> },
    { id: 'lessons', section: 'Lessons', node: <LessonsSlide /> },
    { id: 'next', section: 'What comes next', node: <NextSlide /> },
    { id: 'end', section: 'Thank you', node: <EndSlide /> },
  ]

  return (
    <main id="main">
      <Deck slides={slides} />
    </main>
  )
}

/* ---------- building blocks ---------- */

function Kicker({ children }: { children: ReactNode }) {
  return <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gold">{children}</p>
}

function Heading({ children }: { children: ReactNode }) {
  return <h2 className="mt-3 max-w-4xl font-display text-4xl font-extrabold leading-[1.05] tracking-tight md:text-5xl">{children}</h2>
}

function Card({ icon, title, children }: { icon?: ReactNode; title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 rounded-2xl bg-night-raised p-5">
      {icon && <span className="text-gold">{icon}</span>}
      <h3 className="font-display text-xl font-bold">{title}</h3>
      <div className="text-mist">{children}</div>
    </div>
  )
}

function Shot({ src, alt, className = '' }: { src: typeof dashboardShot; alt: string; className?: string }) {
  return <Image src={src} alt={alt} placeholder="blur" sizes="(min-width: 768px) 40vw, 90vw" className={`h-auto rounded-2xl shadow-2xl ring-1 ring-white/10 ${className}`} />
}

/* ---------- slides ---------- */

function TitleSlide() {
  return (
    <div className="flex flex-col gap-6">
      <Kicker>Course project showcase</Kicker>
      <h1 className="max-w-5xl font-display text-5xl font-extrabold leading-[1.02] tracking-tight md:text-7xl">
        From the QR code on a chocolate bar to the customer&apos;s voice.
      </h1>
      <p className="max-w-3xl text-xl text-mist">
        A working prototype for <strong className="text-ivory">fairafric</strong>, a chocolate brand made in Ghana, built on{' '}
        <strong className="text-ivory">Finde</strong>, a Ghana-built data platform for physical products.
      </p>
      <p className="text-sm text-mist">Use the arrow keys or the buttons below. Press F for full screen.</p>
    </div>
  )
}

function ProblemSlide() {
  return (
    <div>
      <Kicker>The problem</Kicker>
      <Heading>Once a bar leaves the shelf, the brand goes blind.</Heading>
      <div className="mt-10 grid gap-4 md:grid-cols-3">
        <Card icon={<Store className="h-6 w-6" />} title="Sold through retailers">
          fairafric sells through shops and supermarkets. The retailer owns the checkout, so the brand never meets the buyer.
        </Card>
        <Card icon={<EyeOff className="h-6 w-6" />} title="No signal per product">
          Which wrapper, which campaign, which market works? Today there is no data per SKU, only total sales weeks later.
        </Card>
        <Card icon={<MessageSquareHeart className="h-6 w-6" />} title="Feedback is scattered">
          Opinions on taste and packaging live in reviews and social posts. Nobody connects them to the product and campaign.
        </Card>
      </div>
      <p className="mt-8 max-w-3xl text-lg">
        <span className="text-gold">The question:</span> can one QR code on the pack become the brand&apos;s direct line to the people who buy it?
      </p>
    </div>
  )
}

function ConstraintsSlide() {
  const items = [
    ['Privacy first', 'No names, emails or IP addresses. No logins. No cookies or trackers on shopper pages.'],
    ['For a marketing team', 'Non-technical people must click through the whole story in about 10 minutes.'],
    ['Honest data', 'Anything generated or guessed is labelled "Synthetic" or "Hypothesis" in the UI.'],
    ['Fast on a phone', 'A scan in a supermarket must redirect quickly, even if the database is slow.'],
  ]
  return (
    <div>
      <Kicker>The problem · constraints</Kicker>
      <Heading>The rules I had to build within.</Heading>
      <ul className="mt-10 grid gap-4 md:grid-cols-2">
        {items.map(([t, d]) => (
          <li key={t} className="flex gap-4 rounded-2xl bg-night-raised p-5">
            <ShieldCheck aria-hidden className="mt-1 h-6 w-6 shrink-0 text-mint" />
            <div>
              <p className="font-display text-xl font-bold">{t}</p>
              <p className="mt-1 text-mist">{d}</p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

function SolutionSlide() {
  const steps = [
    { icon: <QrCode className="h-7 w-7" />, t: 'Scan', d: 'One QR code per product, campaign and market.' },
    { icon: <Smartphone className="h-7 w-7" />, t: 'Product page', d: 'Story, origin and a link to the shop.' },
    { icon: <MessageSquareHeart className="h-7 w-7" />, t: 'Feedback', d: 'Three quick questions. Anonymous.' },
    { icon: <LayoutDashboard className="h-7 w-7" />, t: 'Dashboard', d: 'Scans and feedback per SKU, live.' },
    { icon: <Bot className="h-7 w-7" />, t: 'Product agent', d: 'Answers questions and shows its sources.' },
  ]
  return (
    <div>
      <Kicker>The solution</Kicker>
      <Heading>A data layer that starts with one QR code.</Heading>
      <ol className="mt-12 grid gap-3 md:grid-cols-5">
        {steps.map((s, n) => (
          <li key={s.t} className="relative flex flex-col gap-3 rounded-2xl bg-night-raised p-5">
            <span className="text-gold">{s.icon}</span>
            <p className="font-display text-xl font-bold">
              <span className="text-mist">{n + 1}.</span> {s.t}
            </p>
            <p className="text-sm text-mist">{s.d}</p>
            {n < steps.length - 1 && (
              <ArrowRight aria-hidden className="absolute -right-3 top-1/2 z-10 hidden h-5 w-5 -translate-y-1/2 text-gold md:block" />
            )}
          </li>
        ))}
      </ol>
      <p className="mt-8 max-w-3xl text-lg text-mist">
        Every scan is stored with its <span className="text-ivory">SKU, campaign, market, time, device and language</span>. The QR code itself carries the
        context, so the shopper never has to tell us anything.
      </p>
    </div>
  )
}

function ShopperSlide() {
  return (
    <div className="grid items-center gap-10 md:grid-cols-[1fr_auto_auto]">
      <div>
        <Kicker>The solution · shopper side</Kicker>
        <Heading>What the shopper sees.</Heading>
        <ul className="mt-6 flex flex-col gap-3 text-lg text-mist">
          <li>A product page in the brand&apos;s own look, opened straight from the camera.</li>
          <li>A feedback form: rating 1 to 5, a taste note, optional free text.</li>
          <li>No account, no cookie banner, nothing to install.</li>
        </ul>
      </div>
      <Shot src={shopperPhone} alt="Product page for Dark 92% on a phone" className="max-h-[60dvh] w-auto md:max-w-52" />
      <Shot src={feedbackPhone} alt="Filled-in feedback form on a phone" className="max-h-[66dvh] w-auto md:max-w-52" />
    </div>
  )
}

function BrandSlide() {
  return (
    <div className="grid items-center gap-8 md:grid-cols-[1fr_1.4fr]">
      <div>
        <Kicker>The solution · brand side</Kicker>
        <Heading>What the brand sees.</Heading>
        <ul className="mt-6 flex flex-col gap-3 text-lg text-mist">
          <li>Product and collection views, filtered by market and campaign.</li>
          <li>Live scans and feedback next to website metrics.</li>
          <li>A product agent that answers questions from the data and lists every source with its date.</li>
        </ul>
      </div>
      <div className="flex flex-col gap-4">
        <Shot src={dashboardShot} alt="Dashboard with scans, feedback and website cards" className="max-h-[36dvh] w-auto self-start" />
        <Shot src={agentShot} alt="Product agent answer with its sources" className="max-h-[32dvh] w-auto self-end" />
      </div>
    </div>
  )
}

function LiveSlide({ qr, scanUrl }: { qr: string; scanUrl: string }) {
  return (
    <div className="grid items-center gap-10 md:grid-cols-[auto_1fr]">
      <div className="flex flex-col items-center gap-4">
        <Kicker>Live demo</Kicker>
        <div
          className="w-64 overflow-hidden rounded-2xl bg-white p-2 md:w-72 [&>svg]:block [&>svg]:w-full"
          role="img"
          aria-label={`QR code for ${scanUrl}`}
          dangerouslySetInnerHTML={{ __html: qr }}
        />
        <p className="text-center text-lg font-semibold">Scan me with your phone camera</p>
        <p className="max-w-72 break-all text-center text-xs text-mist">{scanUrl}</p>
      </div>
      <div className="flex flex-col gap-5">
        <Heading>Try it now: your scan shows up here within seconds.</Heading>
        <LiveCounter />
        <div className="flex flex-wrap gap-3">
          <a href="/dashboard" target="_blank" rel="noopener" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-gold px-5 py-2 font-semibold text-night hover:bg-brand-hover">
            <LayoutDashboard aria-hidden className="h-4 w-4" /> Open the full dashboard
          </a>
          <a href="/" target="_blank" rel="noopener" className="inline-flex min-h-11 items-center gap-2 rounded-full px-5 py-2 font-semibold text-ivory ring-1 ring-mist/40 hover:bg-night-raised">
            Demo guide <ArrowRight aria-hidden className="h-4 w-4" />
          </a>
        </div>
      </div>
    </div>
  )
}

function Box({ icon, title, lines, tone = 'raised' }: { icon: ReactNode; title: string; lines: string[]; tone?: 'raised' | 'gold' }) {
  return (
    <div className={`flex flex-col gap-2 rounded-2xl p-5 ${tone === 'gold' ? 'bg-gold text-night' : 'bg-night-raised'}`}>
      <p className="flex items-center gap-2 font-display text-lg font-bold">
        {icon} {title}
      </p>
      <ul className={`flex flex-col gap-1 text-sm ${tone === 'gold' ? 'text-night/80' : 'text-mist'}`}>
        {lines.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
    </div>
  )
}

function Arrow({ label }: { label: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-1 text-xs text-mist">
      <ArrowRight aria-hidden className="h-6 w-6 rotate-90 text-gold md:rotate-0" />
      {label}
    </div>
  )
}

function ArchitectureSlide() {
  return (
    <div>
      <Kicker>How it is built · architecture</Kicker>
      <Heading>Three parts, one request path.</Heading>
      <div className="mt-10 grid items-stretch gap-3 md:grid-cols-[1fr_auto_1.3fr_auto_1fr]">
        <Box icon={<Smartphone className="h-5 w-5" />} title="Phone or laptop" lines={['Camera opens /r/d92-at', 'Product page and form', 'Dashboard (password)']} />
        <Arrow label="HTTPS" />
        <Box
          icon={<Triangle className="h-5 w-5" />}
          title="Next.js app on Vercel"
          tone="gold"
          lines={['proxy.ts: password gate', '/r/:code: record scan, redirect', '/p, /f, /c: shopper pages', '/api/*: dashboard and agent', 'Region: Dublin (EU)']}
        />
        <Arrow label="server only" />
        <Box icon={<Database className="h-5 w-5" />} title="Supabase Postgres" lines={['Tables: codes, scan_events, feedback', 'SQL functions (RPC)', 'Row-level security on', 'Hosted in the EU']} />
      </div>
      <div className="mt-6 flex items-center gap-3 rounded-2xl border border-dashed border-mist/30 p-4 text-mist">
        <GitBranch aria-hidden className="h-5 w-5 shrink-0 text-gold" />
        <p>
          <span className="text-ivory">GitHub</span> holds the code. Every push to <code className="text-ivory">main</code> triggers a new Vercel deploy; every
          branch gets its own preview URL.
        </p>
      </div>
    </div>
  )
}

function ToolsSlide() {
  return (
    <div>
      <Kicker>How it is built · tools</Kicker>
      <Heading>The tools and what each one did.</Heading>
      <div className="mt-10 grid gap-4 md:grid-cols-3">
        <Card icon={<GitBranch className="h-6 w-6" />} title="GitHub">
          <ul className="flex flex-col gap-1">
            <li>Version control for every change</li>
            <li>Small commits per feature slice</li>
            <li>Decision records (ADRs) and specs live next to the code</li>
            <li>Connected to Vercel for deploys</li>
          </ul>
        </Card>
        <Card icon={<Triangle className="h-6 w-6" />} title="Vercel">
          <ul className="flex flex-col gap-1">
            <li>Hosts the Next.js app</li>
            <li>Auto-deploy on every push</li>
            <li>Preview URL for each branch</li>
            <li>Environment variables keep keys out of the code</li>
          </ul>
        </Card>
        <Card icon={<Database className="h-6 w-6" />} title="Supabase">
          <ul className="flex flex-col gap-1">
            <li>Managed Postgres database in the EU</li>
            <li>Schema as versioned SQL migrations</li>
            <li>Logic in SQL functions, one round trip per scan</li>
            <li>Row-level security: no public access</li>
          </ul>
        </Card>
      </div>
      <p className="mt-6 text-mist">
        Also used: <span className="text-ivory">Next.js 16 + TypeScript</span>, <span className="text-ivory">Tailwind CSS</span>,{' '}
        <span className="text-ivory">Playwright</span> for tests, and <span className="text-ivory">Claude Code</span> as an AI pair programmer.
      </p>
    </div>
  )
}

function ProcessSlide() {
  const steps = [
    ['1', 'Spec', 'SPEC.md: scope, what is real, what is mocked, acceptance criteria.'],
    ['2', 'Slices', 'The build split into small vertical slices: redirect, pages, dashboard, agent…'],
    ['3', 'Decide', 'For each slice: two options, pick one, write it down as an ADR.'],
    ['4', 'Test first', 'Tests written from the spec before the code.'],
    ['5', 'Ship', 'Commit, push to GitHub, Vercel deploys, check on a real phone.'],
  ]
  return (
    <div>
      <Kicker>How it is built · process</Kicker>
      <Heading>How I worked: small slices, decisions written down.</Heading>
      <ol className="mt-10 grid gap-3 md:grid-cols-5">
        {steps.map(([n, t, d]) => (
          <li key={n} className="flex flex-col gap-2 rounded-2xl bg-night-raised p-5">
            <span className="font-display text-4xl font-extrabold text-gold">{n}</span>
            <p className="font-display text-lg font-bold">{t}</p>
            <p className="text-sm text-mist">{d}</p>
          </li>
        ))}
      </ol>
    </div>
  )
}

function CodeSlide({ snippet }: { snippet: CodeSnippet }) {
  return (
    <div className="grid gap-8 md:grid-cols-[1fr_1.6fr]">
      <div>
        <Kicker>Key code</Kicker>
        <Heading>{snippet.title}</Heading>
        <p className="mt-4 font-mono text-sm text-gold">{snippet.file}</p>
        <ul className="mt-6 flex flex-col gap-3 text-mist">
          {snippet.points.map((p) => (
            <li key={p} className="flex gap-2">
              <span className="text-gold" aria-hidden>
                ›
              </span>
              {p}
            </li>
          ))}
        </ul>
      </div>
      <pre className="overflow-x-auto rounded-2xl bg-black/40 p-5 text-[13px] leading-relaxed xl:text-[15px] ring-1 ring-white/10">
        <code>
          {snippet.code.split('\n').map((line, n) => {
            const t = line.trimStart()
            const comment = t.startsWith('//') || t.startsWith('--') || t.startsWith('/*') || t.startsWith('*')
            return (
              <span key={n} className={`block ${comment ? 'text-mint/80' : 'text-ivory'}`}>
                {line || ' '}
              </span>
            )
          })}
        </code>
      </pre>
    </div>
  )
}

function ResultsSlide() {
  const stats = [
    ['3', 'products and 1 collection, with 5 live QR codes'],
    ['15', 'architecture decision records'],
    ['16', 'SQL migrations'],
    ['300+', 'automated tests (unit, API, browser)'],
  ]
  const criteria = [
    'A scan shows on the dashboard within 10 seconds',
    'The redirect carries sku, campaign and market',
    'Feedback stores no names or contact details',
    'Every agent answer lists its sources',
    'All synthetic data and hypotheses are labelled',
    'No video hosted, no trackers',
  ]
  return (
    <div>
      <Kicker>Results</Kicker>
      <Heading>What came out of it.</Heading>
      <div className="mt-8 grid gap-4 md:grid-cols-4">
        {stats.map(([n, l]) => (
          <div key={l} className="rounded-2xl bg-night-raised p-5">
            <p className="font-display text-5xl font-extrabold text-gold">{n}</p>
            <p className="mt-2 text-sm text-mist">{l}</p>
          </div>
        ))}
      </div>
      <p className="mt-8 font-semibold">Acceptance criteria from the spec, all met:</p>
      <ul className="mt-3 grid gap-2 text-mist md:grid-cols-2">
        {criteria.map((c) => (
          <li key={c} className="flex gap-2">
            <ShieldCheck aria-hidden className="h-5 w-5 shrink-0 text-mint" /> {c}
          </li>
        ))}
      </ul>
    </div>
  )
}

function LessonsSlide() {
  const lessons = [
    ['Be specific about what you want', 'A vague request gets a vague build. Clear scope, real names and "done means…" saved the most time.'],
    ['Build every slice for a real user', 'Each feature answers one person’s question, e.g. "Which wrapper gets scanned most in Austria?" for a marketing lead.'],
    ['Decide, specify, test, then build', 'Every slice followed the same order. The example below is the QR redirect.'],
    ['Always document', 'Decisions, specs and the demo script live in the repo, so anyone can pick the work up later.'],
  ]
  const chain = [
    ['ADR', 'docs/adr/0002-qr-redirect-and-scan-log.md', 'Two options, one choice, and why'],
    ['Spec', 'docs/specs/slice-2-qr-redirect.md', 'Exact behaviour and edge cases'],
    ['Tests', 'tests/unit/redirect.spec.ts', 'Written from the spec, fail first'],
    ['Code', 'lib/redirect.ts', 'Written until the tests pass'],
  ]
  return (
    <div>
      <Kicker>Lessons learned</Kicker>
      <Heading>What this build taught me.</Heading>
      <ol className="mt-8 grid gap-3 md:grid-cols-4">
        {lessons.map(([t, d], n) => (
          <li key={t} className="flex flex-col gap-2 rounded-2xl bg-night-raised p-5">
            <span className="font-display text-3xl font-extrabold text-gold">{n + 1}</span>
            <p className="font-display text-lg font-bold leading-snug">{t}</p>
            <p className="text-sm text-mist">{d}</p>
          </li>
        ))}
      </ol>
      <div className="mt-6 rounded-2xl border border-dashed border-mist/30 p-5">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-gold">Lesson 3 in practice · slice 2, the QR redirect</p>
        <ol className="mt-4 grid gap-3 md:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr] md:items-center">
          {chain.map(([step, file, what], n) => (
            <Fragment key={step}>
              <li className="flex flex-col gap-1">
                <p className="font-display text-lg font-bold">{step}</p>
                <p className="break-all font-mono text-xs text-gold">{file}</p>
                <p className="text-sm text-mist">{what}</p>
              </li>
              {n < chain.length - 1 && (
                <li aria-hidden className="hidden md:block">
                  <ArrowRight className="h-5 w-5 text-gold" />
                </li>
              )}
            </Fragment>
          ))}
        </ol>
      </div>
      <p className="mt-5 text-sm text-mist">
        Also learned: plan for the slow path (a shopper never waits for the database), privacy is a design choice, and label what is synthetic.
      </p>
    </div>
  )
}

function NextSlide() {
  const tracks = [
    {
      icon: <Search className="h-6 w-6" />,
      title: 'Research',
      items: [
        'Competitor and market research per product, refreshed on a schedule',
        'Every finding keeps its source link and date',
        'Short snippets inside the dashboard, not long reports',
      ],
    },
    {
      icon: <Bot className="h-6 w-6" />,
      title: 'AI capabilities',
      items: [
        'Agent answers any question over the data, not only prepared ones',
        'Still shows its sources and says when data is missing',
        '"Product as an Agent": the product answers shoppers on scan',
      ],
    },
    {
      icon: <Plug className="h-6 w-6" />,
      title: 'More data sources',
      items: [
        'Real website analytics instead of synthetic numbers',
        'Online shop orders and retailer sell-out data',
        'Reviews and social mentions, linked to the right product',
      ],
    },
    {
      icon: <Target className="h-6 w-6" />,
      title: 'Clearer use cases',
      items: [
        'One view per role: marketing, packaging, sales, product',
        'Each view opens with that role’s top three questions',
        'Suggestions marked as hypotheses until tested',
      ],
    },
  ]
  return (
    <div>
      <Kicker>What comes next</Kicker>
      <Heading>Where the build goes from here.</Heading>
      <div className="mt-8 grid gap-4 md:grid-cols-4">
        {tracks.map((t) => (
          <div key={t.title} className="flex flex-col gap-3 rounded-2xl bg-night-raised p-5">
            <span className="text-gold">{t.icon}</span>
            <h3 className="font-display text-xl font-bold">{t.title}</h3>
            <ul className="flex flex-col gap-2 text-sm text-mist">
              {t.items.map((it) => (
                <li key={it} className="flex gap-2">
                  <span className="text-gold" aria-hidden>
                    ›
                  </span>
                  {it}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-2 text-sm text-mist">
        <span className="font-semibold text-ivory">Smaller next steps:</span>
        {['Run the pilot with first companies', 'Brand logo inside the QR code', 'German language option', 'Weekly email summary per brand'].map((b) => (
          <span key={b} className="rounded-full bg-night-raised px-3 py-1">
            {b}
          </span>
        ))}
      </div>
    </div>
  )
}

function EndSlide() {
  return (
    <div className="flex flex-col gap-6">
      <Kicker>Thank you</Kicker>
      <h2 className="max-w-4xl font-display text-6xl font-extrabold leading-[1.02] tracking-tight md:text-7xl">Questions?</h2>
      <p className="max-w-2xl text-xl text-mist">Next: a short walk through the code in the editor.</p>
      <div className="flex flex-wrap gap-3 text-sm text-mist">
        {['Next.js', 'TypeScript', 'Supabase', 'Vercel', 'GitHub', 'Playwright', 'Tailwind CSS'].map((t) => (
          <span key={t} className="rounded-full bg-night-raised px-3 py-1">
            {t}
          </span>
        ))}
      </div>
    </div>
  )
}
