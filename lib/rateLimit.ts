// Fixed-window counter per address, adapted from the Finde frontend (lib/shortLinkRedirect.ts, createLimiter).
// In memory, so per server instance: it slows a flood, it is not an exact quota.
// The address lives only in this map and is never stored or logged. Expired addresses are deleted on the next
// call, and by a timer when no call comes. A paused serverless instance runs the timer when it resumes.

export const LIMIT_PER_MINUTE = 60
export const WINDOW_MS = 60_000
export const MAX_TRACKED = 10_000

export interface Limiter {
  /** true when this request is within the limit. */
  allow(address: string): boolean
  /** Takes back one counted request, e.g. a successful sign-in. */
  refund(address: string): void
  /** Number of tracked addresses (for tests). */
  size(): number
}

export function createLimiter(
  limit = LIMIT_PER_MINUTE,
  windowMs = WINDOW_MS,
  now: () => number = Date.now,
  maxTracked = MAX_TRACKED,
): Limiter {
  // Oldest window first: an address is only added after its expired entry has been deleted.
  const windows = new Map<string, { start: number; count: number }>()
  let timer: ReturnType<typeof setTimeout> | undefined

  const deleteExpired = (t: number) => {
    for (const [key, value] of windows) {
      if (t - value.start < windowMs) break
      windows.delete(key)
    }
  }
  const scheduleCleanup = () => {
    const oldest = windows.values().next().value
    if (timer || !oldest) return
    timer = setTimeout(() => {
      timer = undefined
      deleteExpired(now())
      scheduleCleanup()
    }, Math.max(1, oldest.start + windowMs - now()))
    timer.unref?.()
  }

  return {
    allow(address: string): boolean {
      const t = now()
      deleteExpired(t)
      const w = windows.get(address)
      if (!w) {
        if (windows.size >= maxTracked) windows.clear()
        windows.set(address, { start: t, count: 1 })
        scheduleCleanup()
        return true
      }
      w.count++
      return w.count <= limit
    },
    refund(address: string): void {
      const w = windows.get(address)
      if (w && w.count > 0) w.count--
    },
    size: () => windows.size,
  }
}

/** The caller's address for rate limiting only: first x-forwarded-for entry, else x-real-ip, else "unknown". */
export function clientAddress(headers: Headers): string {
  const forwarded = headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  if (forwarded) return forwarded
  return headers.get('x-real-ip')?.trim() || 'unknown'
}
