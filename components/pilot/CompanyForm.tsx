'use client'
import { startTransition, useActionState, useEffect, useRef, useState } from 'react'
import { ImagePlus, Loader2, Plus, Trash2 } from 'lucide-react'
import { slugify, MAX_PRODUCTS, MAX_EXTRA_IMAGES, MAX_EXTRA_LINKS, DEFAULT_FLOW_STEPS, FLOW_STEPS, type FlowStep } from '@/lib/companyConfig'
import type { SaveState } from '@/app/admin/actions'
import type { UploadResult } from '@/lib/pilotAdmin'

// Admin form for one pilot company (ADR 0015, step 4; product details ADR 0016). Photos are shrunk in the browser
// (longest side 1600 px, logo 600 px, WebP), then uploaded one per request before the text is saved,
// so a save never passes the host's request size limit.

export const COUNTRIES: [string, string][] = [
  ['GH', 'Ghana'], ['NG', 'Nigeria'], ['CI', "Côte d'Ivoire"], ['KE', 'Kenya'], ['ZA', 'South Africa'], ['SN', 'Senegal'],
  ['DE', 'Germany'], ['AT', 'Austria'], ['CH', 'Switzerland'], ['NL', 'Netherlands'], ['BE', 'Belgium'], ['FR', 'France'],
  ['GB', 'United Kingdom'], ['US', 'United States'],
]

export interface FormProduct {
  key: string
  id: string
  name: string
  description: string
  format: string
  link: string
  imageUrl: string | null
  file: File | null
  preview: string | null
  brand: string
  variant: string
  category: string
  gtin: string
  published: boolean
  gallery: GalleryItem[]
  links: { label: string; url: string }[]
}

interface GalleryItem { key: string; url: string | null; file: File | null; preview: string }

export type InitialProduct = Omit<FormProduct, 'key' | 'file' | 'preview' | 'gallery'> & { gallery: string[] }

export interface FormInitial {
  slug: string
  name: string
  website: string
  brandColor: string
  market: string
  logoUrl: string | null
  flowSteps: FlowStep[]
  videoUrl: string
  products: InitialProduct[]
}

/** What the host offers in the conversation after a scan (ADR 0020), as the admin form explains it. */
const STEP_TEXT: Record<FlowStep, [string, string]> = {
  story: ['Tell me more', 'The short text, extra photos and links of the product.'],
  rate: ['Rate it', 'Stars pop up; a comment box follows that people can skip.'],
  video: ['Watch our story', 'YouTube and Vimeo links play inside the conversation after a tap. Other links open in a new tab.'],
  shop: ['Where to buy', 'A button to the product page on their website.'],
}

type Action = (state: SaveState, form: FormData) => Promise<SaveState>
type UploadAction = (form: FormData) => Promise<UploadResult>

let keySeq = 0
const nextKey = () => `p${++keySeq}`
const emptyProduct = (): FormProduct => ({
  key: nextKey(), id: '', name: '', description: '', format: '', link: '', imageUrl: null, file: null, preview: null,
  brand: '', variant: '', category: '', gtin: '', published: true, gallery: [], links: [],
})
const fromInitial = (p: InitialProduct): FormProduct => ({
  ...p, key: nextKey(), file: null, preview: p.imageUrl,
  gallery: p.gallery.map((url) => ({ key: nextKey(), url, file: null, preview: url })),
})

async function shrink(file: File, max: number): Promise<File> {
  try {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/webp', 0.86))
    if (!blob || (blob.size >= file.size && scale === 1)) return file
    return new File([blob], 'image.webp', { type: 'image/webp' })
  } catch {
    return file
  }
}

const field = 'min-h-11 w-full rounded-xl border border-line bg-canvas px-3.5 py-2 text-base focus:border-green focus:outline-none focus:ring-2 focus:ring-green/30'
const label = 'text-sm font-semibold'

function Problem({ text, id }: { text?: string; id: string }) {
  return text ? <p id={id} role="alert" className="text-sm font-medium text-red-700">{text}</p> : null
}

export function CompanyForm({ mode, initial, action, uploadAction }: {
  mode: 'new' | 'edit'; initial?: FormInitial; action: Action; uploadAction: UploadAction
}) {
  const [state, dispatch, pending] = useActionState(action, null)
  const [uploadProblems, setUploadProblems] = useState<Record<string, string> | null>(null)
  const problems = uploadProblems ?? state?.problems ?? {}
  const [name, setName] = useState(initial?.name ?? '')
  const [slug, setSlug] = useState(initial?.slug ?? '')
  const [slugTouched, setSlugTouched] = useState(mode === 'edit')
  const [website, setWebsite] = useState(initial?.website ?? '')
  const [market, setMarket] = useState(initial?.market ?? 'GH')
  const [brandColor, setBrandColor] = useState(initial?.brandColor ?? '#0F6E56')
  const [logo, setLogo] = useState<{ file: File | null; preview: string | null }>({ file: null, preview: initial?.logoUrl ?? null })
  const [products, setProducts] = useState<FormProduct[]>(
    initial?.products.length
      ? initial.products.map(fromInitial)
      : [emptyProduct()],
  )
  const [flowSteps, setFlowSteps] = useState<FlowStep[]>(initial?.flowSteps ?? DEFAULT_FLOW_STEPS)
  const [videoUrl, setVideoUrl] = useState(initial?.videoUrl ?? '')
  const [busy, setBusy] = useState(false)
  const firstProblem = useRef<HTMLDivElement>(null)

  useEffect(() => {
    // Only when a new answer arrives (server save or upload), never on every keystroke.
    const shown = uploadProblems ?? state?.problems
    if (shown && Object.keys(shown).length) firstProblem.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [state, uploadProblems])

  const shownSlug = slugTouched ? slug : slugify(name)
  const update = (i: number, patch: Partial<FormProduct>) => setProducts((ps) => ps.map((p, k) => (k === i ? { ...p, ...patch } : p)))

  /** Uploads one picked photo; returns its stored URL, or records a problem under `key`. */
  async function put(file: File, max: number, key: string, found: Record<string, string>): Promise<string | null> {
    const fd = new FormData()
    fd.set('slug', mode === 'edit' ? (initial?.slug ?? '') : shownSlug)
    fd.set('mode', mode)
    fd.set('file', await shrink(file, max))
    try {
      const r = await uploadAction(fd)
      if (r.ok) return r.url
      found[key] = r.problem
    } catch {
      found[key] = 'Upload failed. Check the connection and try again.'
    }
    return null
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setUploadProblems(null)
    const found: Record<string, string> = {}
    let logoUrl = logo.file ? null : logo.preview
    if (logo.file) {
      logoUrl = await put(logo.file, 600, 'logo', found)
      if (logoUrl) setLogo({ file: null, preview: logoUrl })
    }
    const sent = [...products]
    for (let i = 0; i < sent.length; i++) {
      const p = sent[i]
      let imageUrl = p.file ? null : p.imageUrl
      if (p.file) imageUrl = await put(p.file, 1600, `products.${i}.image`, found)
      const gallery: GalleryItem[] = []
      for (const g of p.gallery) {
        const url = g.file ? await put(g.file, 1600, `products.${i}.gallery`, found) : g.url
        gallery.push(url ? { ...g, url, file: null, preview: url } : g)
      }
      sent[i] = imageUrl && p.file ? { ...p, imageUrl, file: null, preview: imageUrl, gallery } : { ...p, gallery }
    }
    // Keep what was uploaded, so a second try does not upload the same photos again.
    setProducts(sent)
    if (Object.keys(found).length) {
      setUploadProblems(found)
      setBusy(false)
      return
    }
    const fd = new FormData()
    fd.set('data', JSON.stringify({
      mode, original: initial?.slug, slug: shownSlug, name, website, market, brandColor, flowSteps, videoUrl, logoUrl,
      products: sent.map((p) => ({
        id: p.id, name: p.name, description: p.description, format: p.format, link: p.link, imageUrl: p.imageUrl,
        brand: p.brand, variant: p.variant, category: p.category, gtin: p.gtin, published: p.published,
        gallery: p.gallery.map((g) => g.url).filter(Boolean), links: p.links,
      })),
    }))
    setBusy(false)
    startTransition(() => dispatch(fd))
  }

  const working = busy || pending
  const hasProblems = Object.keys(problems).length > 0

  return (
    <form onSubmit={submit} className="flex flex-col gap-6" data-testid="company-form" noValidate>
      <div ref={firstProblem}>
        {hasProblems && (
          <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-800 ring-1 ring-inset ring-red-200">
            {problems.form ?? 'Some fields need a fix. They are marked below.'}
          </p>
        )}
      </div>

      <section className="flex flex-col gap-4 rounded-2xl bg-surface p-5 ring-1 ring-inset ring-line">
        <h2 className="font-display text-lg font-bold">Company</h2>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="name" className={label}>Company name</label>
          <input id="name" value={name} onChange={(e) => setName(e.target.value)} className={field} required autoFocus={mode === 'new'} aria-invalid={!!problems.name} aria-describedby="name-problem" />
          <Problem id="name-problem" text={problems.name} />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="slug" className={label}>Subdomain</label>
          <div className="flex items-center gap-2">
            <input
              id="slug" value={shownSlug} disabled={mode === 'edit'}
              onChange={(e) => { setSlugTouched(true); setSlug(e.target.value.toLowerCase()) }}
              className={`${field} max-w-60 font-mono`} aria-invalid={!!problems.slug} aria-describedby="slug-hint slug-problem"
            />
            <span className="text-sm text-ink-secondary">.thefinde.com</span>
          </div>
          <p id="slug-hint" className="text-xs text-ink-tertiary">
            {mode === 'edit' ? 'Fixed: the printed QR codes use it.' : 'Made from the name. It goes into the QR codes, so it cannot change later.'}
          </p>
          <Problem id="slug-problem" text={problems.slug} />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="website" className={label}>Website</label>
          <input id="website" value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://example.com" inputMode="url" className={field} aria-invalid={!!problems.website} aria-describedby="website-problem" />
          <Problem id="website-problem" text={problems.website} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="market" className={label}>Country</label>
            <select id="market" value={market} onChange={(e) => setMarket(e.target.value)} className={field}>
              {COUNTRIES.map(([code, n]) => <option key={code} value={code}>{n}</option>)}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="color" className={label}>Brand colour</label>
            <input id="color" type="color" value={brandColor} onChange={(e) => setBrandColor(e.target.value)} className="h-11 w-20 rounded-xl border border-line bg-canvas p-1" />
          </div>
        </div>
        <ImageField
          id="logo" title="Logo (optional)" preview={logo.preview} problem={problems.logo}
          onPick={(file) => setLogo({ file, preview: URL.createObjectURL(file) })}
          onClear={() => setLogo({ file: null, preview: null })}
        />
      </section>

      <section className="flex flex-col gap-4 rounded-2xl bg-surface p-5 ring-1 ring-inset ring-line" data-testid="flow-fields">
        <div>
          <h2 className="font-display text-lg font-bold">Scan experience</h2>
          <p className="mt-1 text-sm text-ink-secondary">
            After a scan, people see &ldquo;Thanks for choosing&rdquo; with the logo, then a conversation: the product card, a greeting, and suggestions to tap. Approved FAQs come first (answered by the AI when the agent is on), then the options you tick here.
          </p>
        </div>
        <div className="flex flex-col gap-2">
          {FLOW_STEPS.map((step) => (
            <label key={step} className="flex cursor-pointer items-start gap-3 rounded-xl bg-canvas px-3.5 py-3 ring-1 ring-inset ring-line has-[:checked]:ring-green">
              <input
                type="checkbox"
                checked={flowSteps.includes(step)}
                onChange={(e) => setFlowSteps((s) => FLOW_STEPS.filter((x) => (x === step ? e.target.checked : s.includes(x))))}
                className="mt-1 h-4 w-4 accent-green"
              />
              <span>
                <span className="block font-semibold">{STEP_TEXT[step][0]}</span>
                <span className="block text-sm text-ink-secondary">{STEP_TEXT[step][1]}</span>
              </span>
            </label>
          ))}
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="videoUrl" className={label}>Video link (optional)</label>
          <input id="videoUrl" value={videoUrl} onChange={(e) => setVideoUrl(e.target.value)} placeholder="https://www.youtube.com/watch?v=..." inputMode="url" className={field} aria-invalid={!!problems.videoUrl} aria-describedby="videoUrl-hint videoUrl-problem" />
          <p id="videoUrl-hint" className="text-xs text-ink-tertiary">Without a link, the video step is left out.</p>
          <Problem id="videoUrl-problem" text={problems.videoUrl} />
        </div>
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="font-display text-lg font-bold">Products</h2>
        <Problem id="products-problem" text={problems.products} />
        {products.map((p, i) => (
          <fieldset key={p.key} data-testid="product-fields" className="flex flex-col gap-4 rounded-2xl bg-surface p-5 ring-1 ring-inset ring-line">
            <legend className="sr-only">Product {i + 1}</legend>
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-ink-secondary">Product {i + 1}</p>
              {products.length > 1 && (
                <button type="button" onClick={() => setProducts((ps) => ps.filter((_, k) => k !== i))} className="inline-flex items-center gap-1 text-sm text-ink-secondary hover:text-red-700">
                  <Trash2 aria-hidden className="h-4 w-4" /> Remove
                </button>
              )}
            </div>
            <div className="grid gap-4 sm:grid-cols-[1fr_10rem]">
              <div className="flex flex-col gap-1.5">
                <label htmlFor={`p${i}-name`} className={label}>Product name</label>
                <input id={`p${i}-name`} value={p.name} onChange={(e) => update(i, { name: e.target.value })} className={field} aria-invalid={!!problems[`products.${i}.name`]} />
                <Problem id={`p${i}-name-problem`} text={problems[`products.${i}.name`]} />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor={`p${i}-format`} className={label}>Size (optional)</label>
                <input id={`p${i}-format`} value={p.format} onChange={(e) => update(i, { format: e.target.value })} placeholder="250 g" className={field} />
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`p${i}-link`} className={label}>Product page on their website (optional)</label>
              <input id={`p${i}-link`} value={p.link} onChange={(e) => update(i, { link: e.target.value })} placeholder="Leave empty to use the website" inputMode="url" className={field} aria-invalid={!!problems[`products.${i}.link`]} />
              <Problem id={`p${i}-link-problem`} text={problems[`products.${i}.link`]} />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`p${i}-description`} className={label}>Short text (optional)</label>
              <textarea id={`p${i}-description`} value={p.description} onChange={(e) => update(i, { description: e.target.value })} rows={2} maxLength={600} className={`${field} min-h-20`} />
            </div>
            <ImageField
              id={`p${i}-image`} title="Photo" preview={p.preview} problem={problems[`products.${i}.image`]}
              onPick={(file) => update(i, { file, preview: URL.createObjectURL(file) })}
              onClear={() => update(i, { file: null, preview: null, imageUrl: null })}
            />
            <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-canvas px-3.5 py-3 ring-1 ring-inset ring-line has-[:checked]:ring-green">
              <input
                type="checkbox" checked={p.published} onChange={(e) => update(i, { published: e.target.checked })}
                className="mt-1 h-4 w-4 accent-green" data-testid="product-published"
              />
              <span>
                <span className="block font-semibold">Published</span>
                <span className="block text-sm text-ink-secondary">
                  Off = draft: the product page is hidden and its QR code shows &ldquo;no longer active&rdquo; until you publish.
                </span>
              </span>
            </label>
            <ProductDetails i={i} p={p} problems={problems} update={(patch) => update(i, patch)} />
          </fieldset>
        ))}
        {products.length < MAX_PRODUCTS && (
          <button type="button" onClick={() => setProducts((ps) => [...ps, emptyProduct()])} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-dashed border-line font-semibold text-ink-secondary hover:border-green hover:text-green">
            <Plus aria-hidden className="h-4 w-4" /> Add product
          </button>
        )}
      </section>

      <div className="sticky bottom-0 -mx-5 flex justify-end border-t border-line bg-canvas/95 px-5 py-4 backdrop-blur">
        <button type="submit" disabled={working} data-testid="save-company" className="inline-flex min-h-12 items-center gap-2 rounded-full bg-green px-6 font-semibold text-white hover:bg-green-deep disabled:opacity-60">
          {working && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />}
          {mode === 'new' ? 'Create company and QR codes' : 'Save changes'}
        </button>
      </div>
    </form>
  )
}

function ProductDetails({ i, p, problems, update }: {
  i: number; p: FormProduct; problems: Record<string, string>; update: (patch: Partial<FormProduct>) => void
}) {
  const filled = !!(p.brand || p.variant || p.category || p.gtin || p.gallery.length || p.links.length)
  const hasProblem = Object.keys(problems).some((k) => /^(brand|variant|category|gtin|gallery|links)\b/.test(k.slice(`products.${i}.`.length)) && k.startsWith(`products.${i}.`))
  const text = (key: 'brand' | 'variant' | 'category' | 'gtin', title: string, placeholder: string, extra: object = {}) => (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={`p${i}-${key}`} className={label}>{title}</label>
      <input
        id={`p${i}-${key}`} value={p[key]} onChange={(e) => update({ [key]: e.target.value })} placeholder={placeholder}
        className={field} aria-invalid={!!problems[`products.${i}.${key}`]} {...extra}
      />
      <Problem id={`p${i}-${key}-problem`} text={problems[`products.${i}.${key}`]} />
    </div>
  )
  return (
    <details open={filled || hasProblem} className="group rounded-xl ring-1 ring-inset ring-line">
      <summary className="cursor-pointer list-none px-3.5 py-3 font-semibold marker:hidden" data-testid="product-details-toggle">
        More details <span className="font-normal text-ink-secondary">(brand, barcode, extra photos and links)</span>
      </summary>
      <div className="flex flex-col gap-4 px-3.5 pb-4">
        <div className="grid gap-4 sm:grid-cols-2">
          {text('brand', 'Brand (optional)', 'Empty = company name')}
          {text('variant', 'Variant (optional)', '70% dark')}
          {text('category', 'Category (optional)', 'Chocolate bar')}
          {text('gtin', 'GTIN / barcode (optional)', '8, 12, 13 or 14 digits', { inputMode: 'numeric' })}
        </div>
        <div className="flex flex-col gap-1.5">
          <span className={label}>Extra photos (optional, up to {MAX_EXTRA_IMAGES})</span>
          <div className="flex flex-wrap items-center gap-3">
            {p.gallery.map((g, k) => (
              <span key={g.key} className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element -- local preview or storage URL */}
                <img src={g.preview} alt="" className="h-20 w-20 rounded-xl object-cover ring-1 ring-inset ring-line" data-testid="gallery-preview" />
                <button
                  type="button" aria-label={`Remove extra photo ${k + 1}`}
                  onClick={() => update({ gallery: p.gallery.filter((_, n) => n !== k) })}
                  className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-surface text-ink-secondary ring-1 ring-line hover:text-red-700"
                >
                  <Trash2 aria-hidden className="h-3.5 w-3.5" />
                </button>
              </span>
            ))}
            {p.gallery.length < MAX_EXTRA_IMAGES && (
              <label htmlFor={`p${i}-gallery`} className="inline-flex min-h-10 cursor-pointer items-center gap-1 rounded-full bg-canvas px-4 text-sm font-semibold ring-1 ring-inset ring-line hover:ring-green">
                <ImagePlus aria-hidden className="h-4 w-4" /> Add photo
                <input
                  id={`p${i}-gallery`} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) update({ gallery: [...p.gallery, { key: nextKey(), url: null, file: f, preview: URL.createObjectURL(f) }] })
                    e.target.value = ''
                  }}
                />
              </label>
            )}
          </div>
          <Problem id={`p${i}-gallery-problem`} text={problems[`products.${i}.gallery`]} />
        </div>
        <div className="flex flex-col gap-2">
          <span className={label}>Extra links (optional, up to {MAX_EXTRA_LINKS})</span>
          {p.links.map((l, k) => (
            <div key={k} className="grid gap-2 sm:grid-cols-[10rem_1fr_auto]" data-testid="link-fields">
              <div>
                <input
                  aria-label={`Link ${k + 1} label`} value={l.label} placeholder="Recipes" maxLength={40}
                  onChange={(e) => update({ links: p.links.map((x, n) => (n === k ? { ...x, label: e.target.value } : x)) })}
                  className={field} aria-invalid={!!problems[`products.${i}.links.${k}.label`]}
                />
                <Problem id={`p${i}-l${k}-label-problem`} text={problems[`products.${i}.links.${k}.label`]} />
              </div>
              <div>
                <input
                  aria-label={`Link ${k + 1} address`} value={l.url} placeholder="https://..." inputMode="url"
                  onChange={(e) => update({ links: p.links.map((x, n) => (n === k ? { ...x, url: e.target.value } : x)) })}
                  className={field} aria-invalid={!!problems[`products.${i}.links.${k}.url`]}
                />
                <Problem id={`p${i}-l${k}-url-problem`} text={problems[`products.${i}.links.${k}.url`]} />
              </div>
              <button
                type="button" aria-label={`Remove link ${k + 1}`} onClick={() => update({ links: p.links.filter((_, n) => n !== k) })}
                className="inline-flex min-h-11 items-center justify-center px-2 text-ink-secondary hover:text-red-700"
              >
                <Trash2 aria-hidden className="h-4 w-4" />
              </button>
            </div>
          ))}
          {p.links.length < MAX_EXTRA_LINKS && (
            <button
              type="button" onClick={() => update({ links: [...p.links, { label: '', url: '' }] })}
              className="inline-flex min-h-10 w-fit items-center gap-1 rounded-full bg-canvas px-4 text-sm font-semibold ring-1 ring-inset ring-line hover:ring-green"
            >
              <Plus aria-hidden className="h-4 w-4" /> Add link
            </button>
          )}
          <Problem id={`p${i}-links-problem`} text={problems[`products.${i}.links`]} />
        </div>
      </div>
    </details>
  )
}

function ImageField({ id, title, preview, problem, onPick, onClear }: {
  id: string; title: string; preview: string | null; problem?: string; onPick: (f: File) => void; onClear: () => void
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className={label} id={`${id}-label`}>{title}</span>
      <div className="flex items-center gap-4">
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element -- local preview or storage URL
          <img src={preview} alt="" className="h-20 w-20 rounded-xl object-cover ring-1 ring-inset ring-line" />
        ) : (
          <span className="flex h-20 w-20 items-center justify-center rounded-xl bg-canvas ring-1 ring-inset ring-line">
            <ImagePlus aria-hidden className="h-6 w-6 text-ink-tertiary" />
          </span>
        )}
        <label htmlFor={id} className="inline-flex min-h-10 cursor-pointer items-center rounded-full bg-canvas px-4 text-sm font-semibold ring-1 ring-inset ring-line hover:ring-green">
          {preview ? 'Replace' : 'Choose image'}
          <input
            id={id} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" aria-labelledby={`${id}-label`}
            onChange={(e) => { const f = e.target.files?.[0]; if (f) onPick(f); e.target.value = '' }}
          />
        </label>
        {preview && (
          <button type="button" onClick={onClear} className="text-sm text-ink-secondary hover:text-red-700">Remove</button>
        )}
      </div>
      <Problem id={`${id}-problem`} text={problem} />
    </div>
  )
}
