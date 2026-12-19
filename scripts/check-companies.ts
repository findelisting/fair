// npm run check:companies: proves pilot companies are kept apart from fairafric (ADR 0015).
//
// Everything runs inside ONE transaction that is always rolled back, so nothing is written,
// and running it during a live demo is safe. It connects with SUPABASE_DB_URL like check:rls.
//
// Checks:
//  1. A scan of a pilot code (record_scan) is filed under the pilot company.
//  2. Event rows get company_id from their SKU; a wrong company_id is refused.
//  3. An event row that points at nothing is refused.
//  4. A click on a pilot product is filed under the pilot company.
//  5. reset_demo deletes and reseeds fairafric only; the pilot company's rows survive.
//  6. The agent counts read fairafric by default and the pilot company only when asked.
//  7. Knowledge rejects foreign products and stale revisions.
import './env'
import postgres from 'postgres'
import { assertDemoProject, dbUrlMatchesProject, normalizeDbUrl } from '../lib/demoProject'
import { requireEnv } from './env'
import { seedPayload } from './seedData'

class Rollback extends Error {}

const CO = 'zz-check-co'

async function main() {
  let ref: string
  try {
    ref = assertDemoProject()
  } catch (e) {
    console.error((e as Error).message)
    process.exitCode = 1
    return
  }
  const normalized = normalizeDbUrl(requireEnv('SUPABASE_DB_URL'))
  if (!normalized || !dbUrlMatchesProject(normalized.url, ref)) {
    console.error(`Refusing to run: SUPABASE_DB_URL is not a valid connection string for the demo project "${ref}".`)
    process.exitCode = 1
    return
  }

  const sql = postgres(normalized.url, { max: 1, prepare: false, ssl: 'require', onnotice: () => {} })
  let failures = 0
  const check = (label: string, ok: boolean, detail = '') => {
    if (!ok) failures++
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${detail ? `  (${detail})` : ''}`)
  }

  try {
    await sql.begin(async (tx) => {
      const refused = async (statement: string, expected?: string) => {
        try {
          await tx.savepoint(async (sp) => {
            await sp.unsafe(statement)
          })
          return false
        } catch (error) {
          return !expected || (error instanceof Error && error.message === expected)
        }
      }

      const [{ code: market }] = await tx<{ code: string }[]>`select code from public.markets order by code limit 1`

      // A throwaway pilot company with one campaign, one SKU and one code.
      await tx`insert into public.companies (id, name, kind) values (${CO}, 'Check company', 'pilot')`
      await tx`insert into public.campaigns (id, name, channel, starts_on, ends_on, company_id)
               values ('zz-check-camp', 'Check campaign', 'wrapper', current_date, current_date + 30, ${CO})`
      await tx`insert into public.skus (id, name, variety, format, company_id)
               values ('zz-check-sku', 'Check bar', 'check', 'bar', ${CO})`
      await tx`insert into public.codes (id, label, target_type, sku_id, campaign_id, market, company_id)
               values ('zz-check-code', 'Check code', 'product', 'zz-check-sku', 'zz-check-camp', ${market}, ${CO})`

      // Knowledge checks run in the same rollback as the catalogue checks.
      await tx`insert into public.companies (id, name, kind) values ('zz-check-other', 'Other', 'pilot')`
      await tx`insert into public.skus (id, name, variety, format, company_id)
               values ('zz-other-bar', 'Other bar', '', '', 'zz-check-other')`
      const knowledge = JSON.stringify({
        kind: 'faq', title: 'Storage?', body: 'Keep cool', category: '', source: 'Label',
        visibility: 'public', status: 'approved', show_as_faq: true, ai: false,
      })
      const [{ id }] = await tx<{ id: string }[]>`
        select public.save_knowledge(${CO}, null, 0, ${tx.json(JSON.parse(knowledge))}, array['zz-check-sku']) as id`
      check('knowledge refuses a mixed-company product list', await refused(
        `select public.save_knowledge('${CO}', '${id}', 1, '${knowledge}', array['zz-check-sku','zz-other-bar'])`,
        'Invalid product selection'))
      await tx`select public.save_knowledge(${CO}, ${id}, 1, ${tx.json(JSON.parse(knowledge))}, array['zz-check-sku'])`
      check('knowledge refuses an edit based on an older version', await refused(
        `select public.save_knowledge('${CO}', '${id}', 1, '${knowledge}', array['zz-check-sku'])`,
        'Stale version'))
      const [sources] = await tx`select count(*)::int as n from public.knowledge_sources where company_id=${CO}`
      check('unchanged knowledge source is reused', sources.n === 1)

      // 1. record_scan
      await tx`select * from public.record_scan('zz-check-code', true, 'mobile', 'x-check', false)`
      const [scan] = await tx<{ company_id: string }[]>`
        select company_id from public.scan_events where code_id = 'zz-check-code'`
      check('pilot scan is filed under the pilot company', scan?.company_id === CO, scan?.company_id)

      // 2. derived company_id, and a wrong one refused
      await tx`insert into public.feedback (sku_id, rating, taste_note) values ('zz-check-sku', 4, 'check')`
      const [fb] = await tx<{ company_id: string }[]>`
        select company_id from public.feedback where sku_id = 'zz-check-sku'`
      check('feedback gets company_id from its SKU', fb?.company_id === CO, fb?.company_id)
      check('feedback with a wrong company_id is refused', await refused(
        `insert into public.feedback (sku_id, rating, taste_note, company_id) values ('zz-check-sku', 4, 'check', 'fairafric')`))

      // 3. an event that points at nothing
      check('page view that points at nothing is refused', await refused(
        `insert into public.page_views (page) values ('product')`))

      // 4. clicks
      await tx`insert into public.clicks (sku_id, target) values ('zz-check-sku', 'shop')`
      const [click] = await tx<{ company_id: string }[]>`select company_id from public.clicks where sku_id = 'zz-check-sku'`
      check('click is filed under the pilot company', click?.company_id === CO, click?.company_id)

      // 4b. product media (ADR 0016): company from its SKU, a wrong company refused
      await tx`insert into public.product_media (sku_id, kind, url, position) values ('zz-check-sku', 'image', 'https://e2e.example/x.webp', 0)`
      const [media] = await tx<{ company_id: string }[]>`select company_id from public.product_media where sku_id = 'zz-check-sku'`
      check('product media is filed under the pilot company', media?.company_id === CO, media?.company_id)
      check('product media with a wrong company_id is refused', await refused(
        `insert into public.product_media (sku_id, kind, url, position, company_id) values ('zz-check-sku', 'image', 'https://e2e.example/y.webp', 1, 'fairafric')`))

      // 6 (before the reset, while fairafric still has its data): agent counts
      const [fa] = await tx<{ n: number }[]>`
        select coalesce(sum(total), 0)::int as n
        from public.agent_chat_counts('scans', null, 'zz-check-sku', null, null, null, null)`
      check('agent counts skip pilot scans by default', fa.n === 0, `${fa.n} rows`)
      const [co] = await tx<{ n: number }[]>`
        select coalesce(sum(total), 0)::int as n
        from public.agent_chat_counts('scans', null, null, null, null, null, null, ${CO})`
      check('agent counts read the pilot company when asked', co.n === 1, `${co.n} rows`)
      const byCode = await tx<{ key: string }[]>`select key from public.agent_scans_by_code(${market})`
      check('scans-by-code question skips pilot codes', !byCode.some((r) => r.key === 'zz-check-code'))

      // 5. reset_demo
      await tx`select public.reset_demo(${tx.json(seedPayload as never)})`
      const [left] = await tx<{ skus: number; codes: number; scans: number; feedback: number; clicks: number }[]>`
        select (select count(*) from public.skus where company_id = ${CO})::int as skus,
               (select count(*) from public.codes where company_id = ${CO})::int as codes,
               (select count(*) from public.scan_events where company_id = ${CO})::int as scans,
               (select count(*) from public.feedback where company_id = ${CO})::int as feedback,
               (select count(*) from public.clicks where company_id = ${CO})::int as clicks`
      check('reset_demo keeps the pilot company rows',
        left.skus === 1 && left.codes === 1 && left.scans === 1 && left.feedback === 1 && left.clicks === 1,
        JSON.stringify(left))
      const [fair] = await tx<{ skus: number; codes: number }[]>`
        select (select count(*) from public.skus where company_id = 'fairafric')::int as skus,
               (select count(*) from public.codes where company_id = 'fairafric')::int as codes`
      check('reset_demo reseeds the fairafric catalogue',
        fair.skus === seedPayload.skus.length && fair.codes === seedPayload.codes.length, JSON.stringify(fair))

      // 7. upsert_company never touches fairafric
      const company = (id: string, code: string) => JSON.stringify({
        company: { id, name: 'X', website: 'https://x.example', brand_color: null, logo_path: null, status: 'active' },
        market: { code: market, name: 'X' },
        campaign: { id: `${id}-pilot`, name: 'X', channel: 'wrapper', starts_on: '2026-12-01', ends_on: '2027-12-01' },
        skus: [{ id: `${id}-p`, name: 'X', variety: '', format: '', description: '' }],
        collections: [], collection_skus: [],
        codes: [{ id: code, label: 'X', target_type: 'brand', sku_id: `${id}-p`, collection_id: null,
                  target_url: 'https://x.example/p', campaign_id: `${id}-pilot`, market, status: 'active' }],
      }).replace(/'/g, "''")
      check('upsert_company refuses the fairafric company', await refused(
        `select public.upsert_company('${company('fairafric', 'zz-check-x')}'::jsonb)`))
      check('upsert_company refuses a code that belongs to fairafric', await refused(
        `select public.upsert_company('${company('zz-check-two', seedPayload.codes[0].id)}'::jsonb)`))
      check('a brand code without a target URL is refused', await refused(
        `insert into public.codes (id, label, target_type, sku_id, campaign_id, market, company_id)
         values ('zz-check-b', 'X', 'brand', 'zz-check-sku', 'zz-check-camp', '${market}', '${CO}')`))

      throw new Rollback('always roll back')
    })
  } catch (e) {
    if (!(e instanceof Rollback)) {
      const msg = (e instanceof Error ? e.message : String(e)).split(normalized.password).join('****')
      console.error(`Could not run the check: ${msg}`)
      process.exitCode = 1
      return
    }
  } finally {
    await sql.end({ timeout: 5 })
  }

  if (failures) {
    console.error(`\n${failures} check(s) failed.`)
    process.exitCode = 1
    return
  }
  console.log('\nOK: pilot companies are kept apart from fairafric (everything rolled back).')
}

main()
