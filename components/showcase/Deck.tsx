'use client'

import { useCallback, useEffect, useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, Maximize } from 'lucide-react'

// Slide shell for /showcase. Slides are rendered on the server and passed in; this only shows one at a time.
// Keys: right arrow, space or Page Down = next; left arrow or Page Up = back; Home/End; F = full screen.
// The slide number is kept in the URL hash, so a reload stays on the same slide.

export interface DeckSlide {
  id: string
  section: string
  node: ReactNode
}

export function Deck({ slides }: { slides: DeckSlide[] }) {
  const last = slides.length - 1
  const fromHash = useSyncExternalStore(subscribeHash, readHash, () => 1)
  const i = Math.max(0, Math.min(last, fromHash - 1))

  const go = useCallback(
    (n: number) => {
      const next = Math.max(0, Math.min(last, n))
      history.replaceState(null, '', `#${next + 1}`)
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    },
    [last],
  )

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
      if (e.altKey || e.ctrlKey || e.metaKey) return
      if (['ArrowRight', 'PageDown', ' '].includes(e.key)) {
        e.preventDefault()
        go(i + 1)
      } else if (['ArrowLeft', 'PageUp'].includes(e.key)) {
        e.preventDefault()
        go(i - 1)
      } else if (e.key === 'Home') go(0)
      else if (e.key === 'End') go(last)
      else if (e.key === 'f' || e.key === 'F') toggleFullscreen()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [go, i, last])

  const slide = slides[i]
  const sectionRef = useRef<HTMLElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)

  // Fit the slide to the screen: when the content is taller than the space (short laptop screens,
  // projectors, browser zoom), shrink it with CSS zoom instead of cutting it off. Phones keep scrolling.
  useLayoutEffect(() => {
    const section = sectionRef.current
    const content = contentRef.current
    if (!section || !content) return
    const fit = () => {
      content.style.zoom = '1'
      if (window.innerWidth < 768) return
      const need = content.offsetHeight
      const avail = section.clientHeight
      if (need > avail) content.style.zoom = String(Math.max(0.5, (avail - 2) / need))
    }
    fit()
    // Web fonts change line heights once they arrive.
    void document.fonts?.ready.then(fit)
    window.addEventListener('resize', fit)
    // Images and the live counter change the height after the first paint.
    content.addEventListener('load', fit, true)
    const mo = new MutationObserver(fit)
    mo.observe(content, { childList: true, subtree: true, characterData: true })
    return () => {
      window.removeEventListener('resize', fit)
      content.removeEventListener('load', fit, true)
      mo.disconnect()
    }
  }, [i])

  return (
    <div className="flex h-[calc(100dvh-2.25rem)] flex-col bg-night text-ivory [--focus-ring:var(--color-gold)]">
      <div className="h-1 w-full bg-night-raised" aria-hidden>
        <div className="h-full bg-gold transition-[width] duration-500 ease-out-soft" style={{ width: `${((i + 1) / slides.length) * 100}%` }} />
      </div>

      <section
        key={slide.id}
        ref={sectionRef}
        aria-roledescription="slide"
        aria-label={`Slide ${i + 1} of ${slides.length}`}
        className="rise-in flex min-h-0 flex-1 flex-col overflow-y-auto"
      >
        {/* my-auto centres the slide when it fits; when it does not, it starts at the top instead of
            spilling over both edges, and offsetHeight is its true height for the fit below. */}
        <div ref={contentRef} className="mx-auto my-auto flex w-full max-w-6xl shrink-0 flex-col px-6 py-8 md:px-12">{slide.node}</div>
      </section>

      <nav aria-label="Slides" className="flex items-center gap-3 border-t border-night-raised px-4 py-2 text-sm text-mist">
        <span className="hidden font-semibold uppercase tracking-[0.18em] text-gold sm:inline">{slide.section}</span>
        <span className="ml-auto tabular-nums">
          {i + 1} / {slides.length}
        </span>
        <button
          type="button"
          onClick={() => go(i - 1)}
          disabled={i === 0}
          aria-label="Previous slide"
          className="inline-flex h-10 w-10 items-center justify-center rounded-full hover:bg-night-raised disabled:opacity-30"
        >
          <ChevronLeft aria-hidden className="h-5 w-5" />
        </button>
        <button
          type="button"
          onClick={() => go(i + 1)}
          disabled={i === last}
          aria-label="Next slide"
          className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-gold text-night hover:bg-brand-hover disabled:opacity-30"
        >
          <ChevronRight aria-hidden className="h-5 w-5" />
        </button>
        <button
          type="button"
          onClick={toggleFullscreen}
          aria-label="Full screen (F)"
          className="hidden h-10 w-10 items-center justify-center rounded-full hover:bg-night-raised md:inline-flex"
        >
          <Maximize aria-hidden className="h-4 w-4" />
        </button>
      </nav>
    </div>
  )
}

function subscribeHash(onChange: () => void) {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}

function readHash(): number {
  const n = Number(location.hash.slice(1))
  return Number.isInteger(n) && n >= 1 ? n : 1
}

function toggleFullscreen() {
  if (document.fullscreenElement) void document.exitFullscreen()
  else void document.documentElement.requestFullscreen?.()
}
