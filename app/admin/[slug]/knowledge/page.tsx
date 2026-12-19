import Link from 'next/link'
import { notFound } from 'next/navigation'
import { loadCompany } from '@/lib/pilotAdmin'
import { supabaseServer } from '@/lib/supabaseServer'
import { KnowledgeForm, type Entry } from '@/components/pilot/KnowledgeForm'

export const dynamic = 'force-dynamic'

type Revision = { version: number; snapshot: Entry; edited_by: string; change_note: string; created_at: string }
const card = 'rounded-2xl bg-surface p-5 ring-1 ring-line [overflow-wrap:anywhere]'

export default async function KnowledgePage({ params, searchParams }: {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ saved?: string }>
}) {
  const { slug } = await params
  const company = await loadCompany(slug)
  if (!company) notFound()
  const products = company.products.map(({ code, name }) => ({ code, name }))
  const { data, error } = await supabaseServer().from('knowledge_records')
    .select('id, knowledge_versions(version,snapshot,edited_by,change_note,created_at)')
    .eq('company_id', slug).order('title')
  if (error) throw new Error('Could not load product knowledge')
  const { saved } = await searchParams
  return (
    <main id="main" className="mx-auto grid max-w-3xl gap-5 px-5 py-10">
      <Link href={`/admin/${slug}`} className="underline">Back to {company.name}</Link>
      <h1 className="text-3xl font-bold">Product knowledge &amp; FAQs</h1>
      {saved && <p role="status">Version saved as {saved}.</p>}
      <details key={data.length} className={card} open={!data.length}>
        <summary className="cursor-pointer font-bold">Add a record</summary>
        <KnowledgeForm slug={slug} products={products} />
      </details>
      {data.map(row => {
        const versions = (row.knowledge_versions as Revision[]).sort((a, b) => b.version - a.version)
        const entry = versions[0].snapshot
        return (
          <details className={card} key={row.id + "-" + versions[0].version}>
            <summary className="cursor-pointer font-semibold">
              {entry.title}
              <span className="block text-sm font-normal text-ink-secondary">
                {entry.status} / {entry.visibility} / v{entry.current_version} / {entry.products.join(', ')}
              </span>
            </summary>
            <KnowledgeForm slug={slug} products={products} entry={entry} />
            <h2 className="mt-6 font-bold">Version history</h2>
            {versions.map(({ version, snapshot: s, created_at, edited_by, change_note }) => (
              <details className="mt-3 border-t border-line pt-3 text-sm" key={version}>
                <summary className="cursor-pointer">v{version} / {s.status} / {new Date(created_at).toISOString()} / {edited_by}</summary>
                <p>{change_note}</p>
                <p>{s.kind} / {s.category} / {s.visibility} / {s.products.join(', ')}</p>
                <p className="font-semibold">{s.title}</p>
                <p className="whitespace-pre-wrap">{s.body}</p>
                <p>Source — {s.source}</p>
                <p>FAQ display {s.show_as_faq ? 'on' : 'off'} / AI use {s.approved_for_ai ? 'on' : 'off'}</p>
                {s.approved_by && <p>Approved by {s.approved_by}</p>}
              </details>
            ))}
          </details>
        )
      })}
    </main>
  )
}
