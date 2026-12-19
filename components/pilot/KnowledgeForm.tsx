'use client'

import { startTransition, useActionState } from 'react'
import { saveKnowledgeAction } from '@/app/admin/actions'

export type Entry = {
  id: string
  current_version: number
  title: string
  body: string
  category: string
  source: string
  kind: string
  products: string[]
  visibility: string
  show_as_faq: boolean
  approved_for_ai: boolean
  status: string
  approved_by: string | null
}

const field = 'mt-1 block w-full rounded-lg border border-line bg-canvas p-2'
const button = 'rounded-full px-4 py-2 font-semibold ring-1 ring-line hover:ring-green'

export function KnowledgeForm({ slug, products, entry: e }: {
  slug: string
  products: { code: string; name: string }[]
  entry?: Entry
}) {
  const [message, action, pending] = useActionState(saveKnowledgeAction, '')
  return (
    <form onSubmit={event => {
      event.preventDefault()
      const data = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter)
      startTransition(() => action(data))
    }} className="mt-4 grid gap-4 text-sm">
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="id" value={e?.id ?? ''} />
      <input type="hidden" name="version" value={e?.current_version ?? 0} />
      <fieldset className="flex flex-wrap gap-3">
        <legend className="mb-2 font-semibold">Products</legend>
        {products.map(p => <label key={p.code}>
          <input type="checkbox" name="products" value={p.code} defaultChecked={e ? e.products.includes(p.code) : products.length === 1} /> {p.name}
        </label>)}
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2">
        <label>Type<select className={field} name="kind" defaultValue={e?.kind}>
          {Object.entries({ faq: 'FAQ', spec: 'Specification', ingredients: 'Ingredients', usage: 'Usage', safety: 'Safety', doc: 'Document', other: 'Other' })
            .map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></label>
        <label>Category (optional)<input className={field} name="category" maxLength={80} defaultValue={e?.category} /></label>
      </div>
      <label>Question or title<input className={field} name="title" required maxLength={200} defaultValue={e?.title} /></label>
      <label>Answer or content<textarea className={field} rows={5} name="body" required maxLength={8000} defaultValue={e?.body} /></label>
      <label>Source name or URL<input className={field} required name="source" maxLength={300} defaultValue={e?.source} /></label>
      <label>Visibility<select className={field} name="visibility" defaultValue={e?.visibility}>
        <option value="internal">Internal</option><option value="public">Public</option>
      </select></label>
      <label><input type="checkbox" name="show" defaultChecked={e?.show_as_faq} /> Show as a public FAQ after approval</label>
      <label><input type="checkbox" name="ai" defaultChecked={e?.approved_for_ai} /> Allow AI use when you click Approve</label>
      <label>Change note (optional)<input className={field} name="note" maxLength={300} /></label>
      <p className="text-ink-secondary">Only approved public records can appear to shoppers. Saving a draft, submitting for review or archiving immediately withdraws the previous version and clears AI approval.</p>
      {message && <p role="alert" className="text-red-700">{message}</p>}
      <fieldset disabled={pending} className="flex flex-wrap gap-3">
        <button className={button} name="decision" value="draft">Save draft</button>
        <button className={button} name="decision" value="pending">Submit for review</button>
        <button className={button + ' bg-green text-white'} name="decision" value="approved">Approve</button>
        {e && <button className={button} name="decision" value="archived">Archive</button>}
      </fieldset>
    </form>
  )
}
