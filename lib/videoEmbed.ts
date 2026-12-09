// Video links a pilot company sets in the admin form (ADR 0015, addendum 2026-12-09).
// YouTube and Vimeo links play inside the scan flow; any other link opens in a new tab instead.
// Pure module: used by the product page and unit tests.
//
// Privacy: the player loads only after the shopper taps play (the card shows the product photo before
// that), from YouTube's privacy-enhanced domain or with Vimeo's do-not-track flag.

/** Origins the page may frame. Must match frame-src in next.config.ts. */
export const EMBED_ORIGINS = ['https://www.youtube-nocookie.com', 'https://player.vimeo.com'] as const

const YT_ID = /^[A-Za-z0-9_-]{11}$/
const VIMEO_ID = /^\d{6,12}$/
const VIMEO_HASH = /^[0-9a-f]{6,20}$/

/** The player address for a YouTube or Vimeo link, or null for any other link. */
export function videoEmbedUrl(link: string | null | undefined): string | null {
  if (!link || !URL.canParse(link)) return null
  const u = new URL(link)
  if (u.protocol !== 'https:') return null
  const host = u.hostname.replace(/^(www|m)\./, '')
  const parts = u.pathname.split('/').filter(Boolean)

  let yt: string | null = null
  if (host === 'youtu.be') yt = parts[0] ?? null
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (parts[0] === 'watch') yt = u.searchParams.get('v')
    else if (['shorts', 'embed', 'live', 'v'].includes(parts[0])) yt = parts[1] ?? null
  }
  if (yt && YT_ID.test(yt)) {
    return `https://www.youtube-nocookie.com/embed/${yt}?autoplay=1&rel=0&playsinline=1&modestbranding=1`
  }

  let id: string | undefined
  let hash: string | null = null
  if (host === 'vimeo.com') {
    id = parts[0]
    hash = parts[1] ?? null
  } else if (host === 'player.vimeo.com' && parts[0] === 'video') {
    id = parts[1]
    hash = u.searchParams.get('h')
  }
  if (id && VIMEO_ID.test(id)) {
    const h = hash && VIMEO_HASH.test(hash) ? `&h=${hash}` : ''
    return `https://player.vimeo.com/video/${id}?autoplay=1&dnt=1${h}`
  }
  return null
}
