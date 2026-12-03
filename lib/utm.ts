// UTM tags on every Finde link to a company's website (ADR 0015, step 5), so the company's own
// analytics (GA4, Plausible, ...) show Finde traffic with no setup. Existing utm_* values are kept.
export function withUtm(link: string, campaign: string, content: string): string {
  const u = new URL(link)
  const set = (k: string, v: string) => {
    if (!u.searchParams.has(k)) u.searchParams.set(k, v)
  }
  set('utm_source', 'finde')
  set('utm_medium', 'qr')
  set('utm_campaign', campaign)
  set('utm_content', content)
  return u.toString()
}
