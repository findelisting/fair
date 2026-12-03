'use client'

import { useEffect, useRef, useState } from 'react'
import { MessageSquareHeart, QrCode } from 'lucide-react'
import type { ShowcaseStats } from '@/lib/showcaseData'

// Live scan and feedback counters for the showcase demo slide. Polls /api/showcase every 3 s.
// A number that goes up glows for a few seconds (the "live-flash" class from globals.css).

const POLL_MS = 3_000
const TIME_FMT = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
const DAY_FMT = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' })
/** Time only for today's events, the date for older ones. */
const TIME = {
  format(d: Date) {
    return d.toDateString() === new Date().toDateString() ? TIME_FMT.format(d) : DAY_FMT.format(d)
  },
}

export function LiveCounter() {
  const [stats, setStats] = useState<ShowcaseStats | null>(null)
  const [offline, setOffline] = useState(false)
  const [flash, setFlash] = useState<{ scans: boolean; feedback: boolean }>({ scans: false, feedback: false })
  const prev = useRef<ShowcaseStats | null>(null)

  useEffect(() => {
    let stop = false
    let timer: ReturnType<typeof setTimeout>
    async function tick() {
      try {
        const res = await fetch('/api/showcase', { cache: 'no-store' })
        if (!res.ok) throw new Error(String(res.status))
        const next = (await res.json()) as ShowcaseStats
        if (stop) return
        const before = prev.current
        if (before) {
          const up = { scans: next.scans > before.scans, feedback: next.feedback > before.feedback }
          if (up.scans || up.feedback) {
            setFlash(up)
            setTimeout(() => !stop && setFlash({ scans: false, feedback: false }), 3_000)
          }
        }
        prev.current = next
        setStats(next)
        setOffline(false)
      } catch {
        if (!stop) setOffline(true)
      }
      if (!stop) timer = setTimeout(tick, POLL_MS)
    }
    void tick()
    return () => {
      stop = true
      clearTimeout(timer)
    }
  }, [])

  return (
    <div className="flex flex-col gap-4" data-testid="showcase-live">
      <div className="grid grid-cols-2 gap-4">
        <Counter icon={<QrCode aria-hidden className="h-5 w-5" />} label="Live scans" value={stats?.scans} flash={flash.scans} />
        <Counter icon={<MessageSquareHeart aria-hidden className="h-5 w-5" />} label="Live feedback" value={stats?.feedback} flash={flash.feedback} />
      </div>
      <div className="rounded-2xl bg-night-raised p-4">
        <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-mist">
          <span className={`h-2 w-2 rounded-full ${offline ? 'bg-gold' : 'bg-mint motion-safe:animate-pulse'}`} aria-hidden />
          {offline ? 'Reconnecting…' : 'Latest events · updates every 3 s'}
        </p>
        <ul className="mt-3 flex flex-col gap-2 text-sm" aria-live="polite">
          {stats?.recent.length ? (
            stats.recent.map((e) => (
              <li key={`${e.kind}-${e.ts}`} className="flex items-baseline gap-3">
                <span className="w-16 shrink-0 tabular-nums text-mist">{TIME.format(new Date(e.ts))}</span>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${e.kind === 'scan' ? 'bg-mint/20 text-mint' : 'bg-gold/20 text-gold'}`}>
                  {e.kind === 'scan' ? 'Scan' : 'Feedback'}
                </span>
                <span className="truncate">
                  {e.label}
                  <span className="text-mist">
                    {e.market ? ` · ${e.market}` : ''} · {e.detail}
                  </span>
                </span>
              </li>
            ))
          ) : (
            <li className="text-mist">{stats ? 'No live events yet. Scan the code to make the first one.' : 'Loading…'}</li>
          )}
        </ul>
      </div>
    </div>
  )
}

function Counter({ icon, label, value, flash }: { icon: React.ReactNode; label: string; value: number | undefined; flash: boolean }) {
  return (
    <div className="rounded-2xl bg-night-raised p-5">
      <p className="flex items-center gap-2 text-sm font-semibold text-mist">
        {icon}
        {label}
      </p>
      <p className={`mt-2 inline-block px-1 font-display text-6xl font-extrabold tabular-nums text-ivory ${flash ? 'live-flash' : ''}`}>
        {value ?? '–'}
      </p>
    </div>
  )
}
