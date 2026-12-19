import 'server-only'
import { supabaseServer } from './supabaseServer'

export async function productFaqs(company: string, sku: string) {
  const { data, error } = await supabaseServer().from('knowledge_records')
    .select('question, body, category, knowledge_record_products!inner(sku_id)')
    .eq('company_id', company).eq('knowledge_record_products.sku_id', sku)
    .eq('visibility', 'public').eq('status', 'approved').eq('show_as_faq', true).eq('kind', 'faq')
    .order('category').order('title')
  if (error) {
    console.error('FAQ lookup failed', error.code)
    return []
  }
  return data.map(({ question, body, category }) => ({ question, body, category }))
}
