import { headers } from 'next/headers'
import { FlaskConical, QrCode } from 'lucide-react'
import { AREA_HEADER, COMPANY_HEADER, pilotDomains, pilotSlugFromHost } from '@/lib/pilotHost'

export const DEMO_BANNER_TEXT = 'Demo prototype, synthetic data'
export const PILOT_BANNER_TEXT = 'Finde pilot · real data from your QR codes only'
export const ADMIN_BANNER_TEXT = 'Finde admin · pilot companies'

/**
 * Shown at the top of every page (CLAUDE.md constraints, APPROACH.md section 6).
 * On a pilot company's host (ADR 0015) there is no synthetic data, so it says so instead.
 */
export async function DemoBanner() {
  const h = await headers()
  const pilot = h.get(COMPANY_HEADER) ?? pilotSlugFromHost(h.get('host'), pilotDomains())
  if (!pilot && h.get(AREA_HEADER) === 'admin') {
    return (
      <div role="note" data-testid="admin-banner" className="sticky top-0 z-50 flex items-center justify-center gap-2 bg-night px-4 py-2 text-center text-sm font-medium text-ivory">
        <span>{ADMIN_BANNER_TEXT}</span>
      </div>
    )
  }
  return (
    <div
      role="note"
      data-testid={pilot ? 'pilot-banner' : 'demo-banner'}
      className="sticky top-0 z-50 flex items-center justify-center gap-2 bg-night px-4 py-2 text-center text-sm font-medium text-ivory"
    >
      {pilot ? <QrCode aria-hidden className="h-4 w-4 shrink-0 text-mint" /> : <FlaskConical aria-hidden className="h-4 w-4 shrink-0 text-gold" />}
      <span>{pilot ? PILOT_BANNER_TEXT : DEMO_BANNER_TEXT}</span>
    </div>
  )
}
