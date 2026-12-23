'use client'

import { startTransition, useActionState, useState } from 'react'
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
  const [kind, setKind] = useState(e?.kind ?? 'faq')
  // New entries are meant for shoppers and the AI unless staff untick it. A draft keeps the intent (public) until approval.
  const aiDefault = e ? e.approved_for_ai || (e.status !== 'approved' && e.visibility === 'public') : true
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
        <label>Type<select className={field} name="kind" value={kind} onChange={(ev) => setKind(ev.target.value)}>
          {Object.entries({ faq: 'FAQ', spec: 'Specification', ingredients: 'Ingredients', usage: 'Usage', safety: 'Safety', doc: 'Document', other: 'Other' })
            .map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></label>
        <label>Category (optional)<input className={field} name="category" maxLength={80} defaultValue={e?.category} /></label>
      </div>
      <label>{kind === 'faq' ? 'Question' : 'Title'}<input className={field} name="title" required maxLength={200} defaultValue={e?.title}
        placeholder={kind === 'faq' ? 'e.g. Does it contain milk?' : 'e.g. Ingredients'} /></label>
      <label>{kind === 'faq' ? 'Answer' : 'Content'}<textarea className={field} rows={5} name="body" required maxLength={8000} defaultValue={e?.body} /></label>
      <label>Where this comes from<input className={field} required name="source" maxLength={300} defaultValue={e?.source}
        placeholder="e.g. Pack label, or https://…" /></label>
      <fieldset className="grid gap-2">
        <legend className="mb-1 font-semibold">Who can use it</legend>
        <label className={kind === 'faq' ? '' : 'text-ink-tertiary'}>
          <input type="checkbox" name="show" defaultChecked={e ? e.show_as_faq : true} disabled={kind !== 'faq'} /> Show it on the product page as an FAQ
          {kind !== 'faq' && <span> (only for the FAQ type)</span>}
        </label>
        <label><input type="checkbox" name="ai" defaultChecked={aiDefault} /> Let the product AI agent answer with it</label>
        <p className="text-ink-secondary">Tick neither to keep it as an internal note for staff only. Nothing reaches shoppers or the AI until you click <b>Approve</b>.</p>
      </fieldset>
      <label>Change note (optional)<input className={field} name="note" maxLength={300} /></label>
      <p className="text-ink-secondary">Save draft or Submit for review takes the current version off the product page until it is approved again.</p>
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
