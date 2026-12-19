'use server'
import { supabaseServer } from '@/lib/supabaseServer'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { SESSION_COOKIE, gateConfig, verifySession } from '@/lib/session'
import { deleteCompany, loadCompany, renewDashboardLink, saveCompany, setActive, setAgent, uploadImage, type UploadResult } from '@/lib/pilotAdmin'
import { addDomain } from '@/lib/vercelDomains'
import { companyHost } from '@/lib/pilotAdmin'

// Admin actions (ADR 0015, step 4). The proxy already keeps /admin behind the demo password;
// each action checks the session again, because an action is its own POST endpoint.
async function requireAdmin() {
  const cfg = gateConfig()
  const token = (await cookies()).get(SESSION_COOKIE)?.value
  if (!cfg || !(await verifySession(token, cfg.secret))) redirect('/login?next=/admin')
}

const slugOf = (form: FormData) => {
  const s = String(form.get('slug') ?? '')
  if (!/^[a-z0-9][a-z0-9-]{1,19}$/.test(s)) throw new Error('bad company id')
  return s
}

export type SaveState = { problems: Record<string, string> } | null

export async function saveCompanyAction(_prev: SaveState, form: FormData): Promise<SaveState> {
  await requireAdmin()
  const r = await saveCompany(form)
  if (!r.ok) return { problems: r.problems }
  revalidatePath('/admin')
  redirect(`/admin/${r.slug}`)
}

/** One photo per call (ADR 0016, decision 7). Returns the stored URL or a problem to show next to the field. */
export async function uploadImageAction(form: FormData): Promise<UploadResult> {
  await requireAdmin()
  return uploadImage(form)
}

export async function renewLinkAction(form: FormData) {
  await requireAdmin()
  const slug = slugOf(form)
  await renewDashboardLink(slug)
  redirect(`/admin/${slug}?link=new`)
}

export async function setActiveAction(form: FormData) {
  await requireAdmin()
  const slug = slugOf(form)
  await setActive(slug, form.get('active') === 'true')
  redirect(`/admin/${slug}`)
}

export async function setAgentAction(form: FormData) {
  await requireAdmin()
  const slug = slugOf(form)
  await setAgent(slug, form.get('enabled') === 'true')
  redirect(`/admin/${slug}#agent`)
}

export async function addDomainAction(form: FormData) {
  await requireAdmin()
  const slug = slugOf(form)
  await addDomain(companyHost(slug))
  redirect(`/admin/${slug}`)
}

export async function deleteCompanyAction(form: FormData) {
  await requireAdmin()
  const slug = slugOf(form)
  const company = await loadCompany(slug)
  if (!company) redirect('/admin')
  if (String(form.get('confirm') ?? '').trim() !== company.id) redirect(`/admin/${slug}?delete=mismatch#danger`)
  await deleteCompany(slug)
  revalidatePath('/admin')
  redirect('/admin?deleted=1')
}

export async function saveKnowledgeAction(_previous: string, form: FormData) {
  await requireAdmin()
  const slug = slugOf(form)
  const value = (key: string) => String(form.get(key) ?? '').trim()
  const products = form.getAll('products').map(String)
  const status = value('decision')
  const show = form.has('show')
  const ai = status === 'approved' && form.has('ai')
  if (!products.length) return 'Select at least one product.'
  if (!value('title') || !value('body') || !value('source')) return 'Enter a title, content and source.'
  if (show && value('kind') !== 'faq') return 'Only FAQs can appear in the FAQ section.'
  if ((show || ai) && value('visibility') !== 'public') return 'Choose public visibility or clear the public FAQ and AI options.'
  const { error } = await supabaseServer().rpc('save_knowledge', {
    p_company: slug, p_id: value('id') || null, p_version: Number(value('version')), p_products: products,
    p_data: {
      kind: value('kind'), title: value('title'), body: value('body'), category: value('category'),
      visibility: value('visibility'), source: value('source'), note: value('note'),
      status, show_as_faq: show, ai,
    },
  })
  if (error) return error.message.includes('Stale version')
    ? 'This record has changed. Copy your edits and reload before saving.'
    : 'Could not save. Check the product selection and try again.'
  const path = `/admin/${slug}/knowledge`
  revalidatePath(path)
  redirect(path + '?saved=' + status)
}
