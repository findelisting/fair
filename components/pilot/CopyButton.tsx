'use client'
import { useState } from 'react'
import { Check, Copy } from 'lucide-react'

export function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [done, setDone] = useState(false)
  return (
    <button
      type="button"
      onClick={async () => {
        await navigator.clipboard.writeText(text)
        setDone(true)
        setTimeout(() => setDone(false), 1500)
      }}
      className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-canvas px-4 text-sm font-semibold ring-1 ring-inset ring-line hover:ring-green"
    >
      {done ? <Check aria-hidden className="h-4 w-4 text-green" /> : <Copy aria-hidden className="h-4 w-4" />}
      {done ? 'Copied' : label}
    </button>
  )
}
