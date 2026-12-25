'use client'

import { useEffect, useState } from 'react'
import { HostThread } from './HostThread'
import { Logo, type FlowCompany, type FlowSku } from './flowParts'

// Scan experience on /p/<sku> (ADR 0020): the animated "Thanks for choosing" intro, then the AI host conversation
// (HostThread). Without JavaScript the plain product page shows instead (see app/p/[sku]/page.tsx).
// Animations live in app/globals.css (.flow-*, .thread-*) and are switched off for prefers-reduced-motion.

export type { FlowCompany, FlowSku } from './flowParts'
export { ExtraMedia } from './flowParts'

const INTRO_MS = 2200

export function ScanFlow({ company, sku, submissionId }: { company: FlowCompany; sku: FlowSku; submissionId: string }) {
  const [intro, setIntro] = useState(true)
  return (
    <main
      id="main"
      data-testid="scan-flow"
      data-view={intro ? 'intro' : 'thread'}
      style={{ ['--company' as string]: company.brandColor }}
      className="scan-flow relative flex min-h-[calc(100dvh-36px)] flex-col bg-canvas"
    >
      {intro ? <Intro company={company} sku={sku} onDone={() => setIntro(false)} /> : <HostThread company={company} sku={sku} submissionId={submissionId} />}
    </main>
  )
}

function Intro({ company, sku, onDone }: { company: FlowCompany; sku: FlowSku; onDone: () => void }) {
  // The intro moves on by itself; a tap moves on sooner.
  useEffect(() => {
    const t = setTimeout(onDone, INTRO_MS)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per visit
  }, [])
  const words = sku.name.split(/\s+/)
  return (
    <button
      type="button"
      onClick={onDone}
      data-testid="flow-intro"
      className="relative flex flex-1 flex-col items-center justify-center gap-7 overflow-hidden px-6 text-center focus:outline-none"
    >
      {sku.image && (
        // eslint-disable-next-line @next/next/no-img-element -- storage URL, decorative backdrop
        <img src={sku.image} alt="" className="flow-backdrop pointer-events-none absolute inset-0 h-full w-full object-cover opacity-20 blur-2xl" />
      )}
      <span className="relative flex h-36 w-36 items-center justify-center">
        <svg aria-hidden viewBox="0 0 100 100" className="absolute inset-0 h-full w-full -rotate-90">
          <circle cx="50" cy="50" r="46" fill="none" strokeWidth="3" className="stroke-line" />
          <circle cx="50" cy="50" r="46" fill="none" strokeWidth="3" strokeLinecap="round" pathLength={100} className="flow-ring stroke-[var(--company)]" />
        </svg>
        <span className="flow-logo">
          <Logo company={company} size="lg" />
        </span>
      </span>
      <span className="relative flex flex-col items-center gap-2">
        <span className="flow-word text-sm font-semibold uppercase tracking-[0.22em] text-[var(--company)]" style={{ animationDelay: '500ms' }}>
          Thanks for choosing
        </span>
        <span className="font-display text-4xl font-extrabold leading-tight tracking-tight" data-testid="flow-intro-name">
          {words.map((w, i) => (
            <span key={i}>
              <span className="flow-word inline-block" style={{ animationDelay: `${650 + i * 100}ms` }}>{w}</span>
              {i < words.length - 1 ? ' ' : ''}
            </span>
          ))}
        </span>
        <span className="flow-word text-ink-secondary" style={{ animationDelay: `${750 + words.length * 100}ms` }}>
          from {company.name}
        </span>
      </span>
      <span className="flow-hint relative text-xs text-ink-tertiary">Tap to continue</span>
    </button>
  )
}
