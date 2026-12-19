export type Faq = { question: string; body: string; category: string }

export function ProductFaqs({ items }: { items?: Faq[] }) {
  if (!items?.length) return null
  return (
    <section className="w-full text-left [overflow-wrap:anywhere]">
      <h2 className="mb-3 text-lg font-bold">Frequently asked questions</h2>
      {items.map(({ question, category, body }, index) => (
        <details key={index} className="border-t border-line py-3">
          <summary className="cursor-pointer font-semibold">
            {category && <span className="mr-2 text-sm text-ink-secondary">{category}</span>}
            {question}
          </summary>
          <p className="mt-2 whitespace-pre-wrap leading-relaxed text-ink-secondary">{body}</p>
        </details>
      ))}
    </section>
  )
}
