# Finde physical product intelligence platform: Phase 1 audit, gap analysis and plan

Date: 2026-12-19. Status: **for approval. No code has been changed.**

Scope of the audit: this repository (`finde-fairafric-demo`, commit `c3c7b6f`) and its demo Supabase schema (17 migrations). For comparison it also covers the read-only clone of Finde production in `Desktop/finde-reference` (snapshot of 17 Nov 2026, possibly out of date).

---

## 1. Current architecture overview

**Stack.** Next.js 16 (App Router, React 19, TypeScript, Tailwind 4) runs on Vercel in project `finde-demo`. Supabase Postgres runs in the EU. Tests use Playwright in three suites: unit, e2e and browser. There is no ORM. SQL lives in migrations and RPC functions.

**Data access model.** Every table has RLS forced on, with no policies. The `anon` and `authenticated` roles have no grants. Only server code reaches the data, through the service-role key (`lib/supabaseServer.ts`). Tenant isolation therefore lives in app code and in DB triggers, not in RLS.

**Hosts and routing (`proxy.ts`).**
- **Demo host** (`fairafric-demo.thefindeapp.com`): the fairafric demo. It uses synthetic data, and one shared password plus an HMAC cookie gates `/dashboard`, `/admin` and the APIs.
- **Pilot hosts** (`<slug>.thefinde.com`): one per company. They expose only `/`, `/r`, `/p`, `/f`, `/c`, `/o`, `/v` and `/d/<token>`. Everything else returns 404. The proxy sets the company from the host and strips any client-sent copy of that header.

**Tables today.**

| Table | Role |
|---|---|
| `companies` | Tenant (`kind` demo/pilot), branding, dashboard token hash, `flow_steps`, `video_url` |
| `skus` | Product. Text slug id, name, variety, format, description, status, `image_path`, `link`, `company_id` |
| `collections`, `collection_skus` | Groups of SKUs (shared collection code) |
| `campaigns` | Campaign with fixed channel enum and dates |
| `codes` | QR code. Points to a SKU, a collection or a brand URL. Carries campaign and market. Active/inactive |
| `markets` | Shared country list |
| `scan_events` | One row per scan: device, language, country/city from host geo headers, `is_bot`, `source` live/synthetic |
| `page_views`, `clicks` | Page views (product/feedback/collection) and outbound clicks (shop/website/video) |
| `feedback` | Rating, taste note, free text, themes |
| `web_aggregates` | Mock website connector (fairafric only, synthetic) |
| `insight_checks` | "Useful and accurate?" taps on demo insight cards |

A trigger, `set_event_company`, derives `company_id` on every event row from its SKU, collection or campaign. It refuses a mismatch, so one company's event cannot be filed under another company.

**Two products in one codebase.**
1. *fairafric demo*: synthetic history, dashboard, deterministic "product agent" (`lib/agent.ts`, `lib/agentChat.ts`), competitor and hypothesis panels, QR print sheet.
2. *Pilot*: `/admin` form (behind the demo password) creates a company, its products, its codes and an automatic Vercel subdomain. A guided scan flow follows: intro, story, star rating, video link, shop link. A real-data-only dashboard sits at an unguessable link `/d/<token>`.

**Finde production (reference only, not this repo).** It has Supabase Auth (sign-up, login, password reset), a business dashboard, `finde_objects` + `object_short_links`, receipts and orders, and one AI wrapper (`lib/ai/index.ts`, Groq `openai/gpt-oss-20b`). It also has per-business monthly AI caps (`lib/ai/usage.ts`, 50 text generations a month).

---

## 2. Existing functionality to retain

| What | Where | Why it fits the new direction |
|---|---|---|
| QR redirect + scan logging, bot flag, no IP stored | `app/r/[code]`, `record_scan()`, `lib/redirect.ts`, `lib/ua.ts` | This is the Physical Access Layer. It already resolves code to product and keeps destinations stable |
| **Product identity already separate from the QR code** | `codes` → `skus` | Spec §3 asks for exactly this. A new identifier type (NFC, Vision) can become another row type later without touching products |
| Inactive-code page instead of a dead link | `app/code-inactive` | Preserves printed codes |
| Tenant table + `company_id` everywhere + derive-and-refuse trigger | migrations `20261202120000*` | Base for multi-tenant isolation (Scenario E) |
| Clash checks on ids across companies | `upsert_company()` | Keeps one company from taking another's SKU or code id |
| Pilot admin form, image upload with magic-byte check, Supabase Storage bucket | `app/admin`, `lib/pilotAdmin.ts` | Becomes "Finde staff: create organisation" |
| Automatic subdomain through the Vercel API | `lib/vercelDomains.ts` | Each organisation keeps `<slug>.thefinde.com` |
| Public product page, guided scan flow, feedback, video *link* (never hosted), shop link | `components/pilot/*`, `app/p`, `app/f`, `app/o`, `app/v` | The consumer experience the agent plugs into |
| Real-data-only stats module | `lib/pilotStats.ts`, `components/pilot/DashboardTabs.tsx` | Base for §6.1 product performance |
| Downloadable/printable QR sheet | `lib/qrSheet.ts`, `app/dashboard/codes` | Spec §3 "downloadable QR code" |
| "Show sources, say what I cannot answer" agent pattern | `lib/agentChat.ts` (`UNKNOWN_TEXT`) | The same honesty rule the public agent needs. The code itself is analytics-only (see §3) |
| Security baseline: CSP, pinned redirect hosts, login rate limit, AES-GCM helper | `next.config.ts`, `lib/rateLimit.ts`, `lib/tokenBox.ts` | Reused for public endpoints and for encrypting contact details |
| Isolation checks | `npm run check:companies`, `npm run check:rls` | Extend for every new table |
| Test suites (209+ unit, e2e, browser) | `tests/` | Regression net for every phase |
| fairafric demo with synthetic data | demo host | Keep it as the sales demo, isolated (`kind = 'demo'`). Never shown on pilot or customer hosts |

---

## 3. Functionality requiring modification

1. **Access control (largest change).** Today there are no user accounts. `/admin` uses one shared password for all of Finde. A company sees its dashboard through a bearer link in the URL, so anyone who has the link sees everything and the link has no owner. The spec needs users, organisation membership, roles and server-side authorisation. *Change:* Supabase Auth (already used by Finde production) plus a `memberships` table. Replace `/d/<token>` with a signed-in dashboard. The token links keep working until each company has an account, then they are switched off.
2. **Product identity fields.** `skus` lacks brand, GTIN, category, variant, timestamps, multiple images and a publication state (draft/published/archived). Today it has only active/inactive. *Change:* add the columns. Keep the text slug id as the stable public identifier, so no printed QR destination changes.
3. **Products tied to one campaign per company.** The pilot creates exactly one campaign, and its channel enum is fixed (`wrapper`, `shelf_talker`, `influencer`, `trade_fair`). *Change:* allow several campaigns per organisation, and make the channel free text or a longer list.
4. **Public product page.** It has story, rating, video link and shop link. It has no FAQs, no extra links or promotional blocks, and no agent. *Change:* add an FAQ section and a prominent "Ask about this product" entry point. The page stays fully usable without the AI.
5. **Event model.** Scans, page views, clicks and feedback live in separate tables, which is good: the spec says not to merge these metrics. Content and FAQ interactions have nowhere to go. There is no anonymous session id, by design: public pages set no cookie. *Change:* add one `interaction_events` table for content events (FAQ open, link tap, agent opened). Keep scans and page views separate. The session id needs a decision (§9).
6. **"Product agent" naming.** The existing agent is an internal analytics helper for the fairafric demo. It parses questions into counting queries, and it uses no LLM and no product knowledge. It is not the external product agent the spec describes. *Change:* leave it in the demo. Build the public agent as a new module, and do not mix the two.
7. **Rate limiting.** The limiter is in memory and per server instance. That is fine for login. It is not enough for a paid AI endpoint. *Change:* add a DB-backed quota per organisation per month and per session or address per hour, on top of the in-memory limiter.
8. **`/admin`.** It becomes the Finde-staff console: create an organisation, invite its first owner, suspend it. Day-to-day product editing moves to the manufacturer's own dashboard.
9. **Company deletion.** `delete_company()` hard-deletes all data. That is fine as an admin tool. It needs to cover the new tables, and it needs an audit entry.

---

## 4. Missing functionality

| Area | Missing |
|---|---|
| Accounts | Users, organisation membership, roles (owner, editor, viewer), invites, sign-in, account settings |
| Onboarding | Guided flow: register product → info and FAQs → configure page → enable agent → preview → publish → download QR |
| Product knowledge | Knowledge records with source, visibility (public/internal), approval status, author/approver, version history, archive |
| FAQs | Create/edit/delete, categories, many-to-many with products, "show publicly" and "approved for AI" as separate flags, engagement counts |
| Public AI agent | Shared runtime, retrieval, evidence gate, grounded answer, sensitive-topic rules, failure handling |
| Conversation log | Conversations, messages, answer state (6 states), sources used, category, per-answer helpful/not helpful |
| Knowledge gaps | Gap records, grouping of similar questions, occurrence counts, inbox with assign, answer, approve, merge, dismiss, reopen, publish as FAQ, history |
| Follow-up | Opt-in contact with consent, stored apart from analytics, email or WhatsApp notification |
| Notifications | Alert to the manufacturer on a new gap. Outbox with retries |
| Analytics | AI performance, consumer intelligence, knowledge coverage, date-range filter, campaign filter on pilot dashboard |
| Operations | Audit log, AI usage and cost metering, data export (CSV), error reporting (no Sentry or similar today), retention and deletion jobs, background jobs (none today) |
| Commercial | Billing and subscriptions: none in this repo. Usage limits per plan |
| External data | No connectors exist besides the mock `web_aggregates`. As the spec says, none get built now. The schema only reserves a `knowledge_sources.kind` for them |

---

## 5. Proposed database changes

Rules: extend existing tables where they fit. New tables get `uuid` ids, a `company_id` with an FK to `companies`, `created_at` and `updated_at`, and the same lockdown (RLS forced, service role only). Each new table is added to `check:companies` and `check:rls`. `companies` *is* the Organisation entity, so it is not duplicated.

| Conceptual entity | Proposal |
|---|---|
| Organisation | `companies` (existing). Add `plan`, `ai_enabled`, `ai_monthly_cap` |
| User | Supabase `auth.users` (no copy) |
| Organisation membership | **new** `memberships(user_id, company_id, role owner/editor/viewer, invited_by, created_at)` |
| Product | `skus` (existing). Add `brand`, `gtin` (checked digits, nullable), `category`, `variant`, `publish_status draft/published/archived`, `published_at`, `created_at`, `updated_at`, `agent_enabled` |
| Product identity / QR code | `codes` (existing). Add `kind text default 'qr'` so NFC or other identifiers can be added later. Batch or item identity: reserve nullable `batch_ref` only when needed (not now) |
| Campaign | `campaigns` (existing). Relax the channel enum |
| Product content | **new** `product_media(sku_id, kind image/link/promo, url or storage path, label, position)`. Videos stay links only |
| Knowledge source | **new** `knowledge_sources(kind manual/url/document/gap_answer/connector, title, url, storage_path, fetched_at)` |
| Knowledge record + FAQ | **new** `knowledge_records(kind faq/spec/ingredients/usage/safety/doc/other, question nullable, title, body, category, visibility public/internal, status draft/pending/approved/archived, show_as_faq bool, source_id, current_version, author_id, approved_by, approved_at)`. A FAQ is a record with a question and `show_as_faq`. "Approved for AI" is `status = approved` and `visibility = public`. This gives the spec's three distinct sets (public FAQ, AI-approved, pending) in one table, with no duplicates |
| Record ↔ product | **new** `knowledge_record_products(record_id, sku_id)`. This lets an organisation reuse one FAQ across products |
| Knowledge version | **new** `knowledge_versions(record_id, version, title, question, body, status, edited_by, change_note, created_at)`, append-only. Answers cite `(record_id, version)` |
| Retrieval index | Postgres full-text `tsvector` generated column on `knowledge_records` + `pg_trgm`. Optional **new** `knowledge_chunks(record_id, version, text, embedding vector)` only if embeddings are approved (§6) |
| Interaction event | Keep `scan_events`, `page_views`, `clicks`, `feedback`. **New** `interaction_events(kind faq_open/link_tap/media_view/agent_open/answer_feedback, sku_id, campaign_id, session_id nullable, ref_id, ts)` |
| Conversation | **new** `conversations(sku_id, code_id, campaign_id, session_id, country, device_type, started_at)` |
| Conversation message | **new** `conversation_messages(conversation_id, question, answer, status answered/partial/clarification/unanswered/escalated/human_resolved, category, sensitive bool, sources jsonb [{record_id, version, score}], retrieval_top_score, model, tokens_in, tokens_out, cost_estimate, latency_ms, gap_id, helpful bool null, created_at)` |
| Knowledge gap | **new** `knowledge_gaps(sku_id, canonical_question, category, status new/pending_review/assigned/answer_provided/approved/resolved/dismissed, occurrences, first_seen, last_seen, assigned_to, draft_answer, resolved_record_id, merged_into)`. Each asking keeps its own `conversation_messages` row, linked by `gap_id` (Scenario D) |
| Human resolution / history | **new** `gap_events(gap_id, actor_id, action, note, created_at)`, append-only |
| Notification | **new** `notifications(kind, recipient, channel, payload, status queued/sent/failed, attempts, next_attempt_at, idempotency_key unique)`, used as an outbox |
| Consent record + contact | **new** `follow_up_requests(gap_id, message_id, channel email/whatsapp, contact_enc (AES-GCM, `lib/tokenBox` pattern), consent_text, consent_at, notified_at, delete_after)`. No FK from analytics tables into it |
| Audit trail | **new** `audit_log(company_id, actor_id, action, entity, entity_id, diff jsonb, created_at)` |
| AI usage | **new** `ai_usage(company_id, month, questions, tokens_in, tokens_out, cost_estimate)`, with an atomic increment and cap check (same idea as production `lib/ai/usage.ts`) |

No existing column is dropped. No existing row changes meaning. Synthetic fairafric rows stay where they are. Every customer-facing query filters `kind = 'pilot'` or `company_id`, and the demo host stays the only place they show.

---

## 6. Proposed AI architecture

**One shared runtime, one public endpoint:** `POST /api/ask`, served only on organisation hosts.

1. **Resolve.** The company comes from the host (proxy header), never from the request body. The SKU must belong to that company and be `published` with `agent_enabled`. Otherwise return 404.
2. **Guard.** Length cap (about 300 characters). Rate limit per address and per session. Then the organisation's monthly AI cap. When the cap is reached, the agent falls back to "see the FAQs below" and logs the question as unanswered, without calling the model.
3. **Log first.** Insert the `conversation_messages` row with status `pending` *before* any model call. A provider failure therefore never loses the question (Scenario I).
4. **Retrieve.** SQL loads only `approved` + `public` records linked to this SKU (plus organisation-wide records linked to it), filtered by `company_id` and `sku_id` in the same query. Internal records are never loaded into the public path, so they cannot leak through the prompt. Ranking: full-text + trigram score. One product usually holds tens of records, so the top 8 fit in context easily. Embeddings are optional (decision §9).
5. **Evidence gate (in code, not model self-report).** The question escalates without generation when the top score is below a threshold or nothing is retrieved. A sensitive question (allergen, health, safety, regulatory: keyword list + model category) also escalates when no approved record of kind `safety` or `ingredients` matches above a stricter threshold.
6. **Generate.** The system prompt holds rules only. Product data and the question go in as delimited data. The model gets no tools and no browsing. Output must be JSON: `{status, answer, cited: [record ids], category}`.
7. **Verify grounding.** Code rejects the answer when `cited` is empty, when it cites a record that was not retrieved, or when the JSON is invalid. A rejected answer becomes an escalation. The model can report conflicting records as `clarification`. Conflicting approved records are also flagged in the dashboard.
8. **Escalate.** One transaction: find a similar open gap for the same SKU (`pg_trgm` similarity, or embedding distance if enabled). If found, increment it; if not, create a new gap. Link the message. Queue the manufacturer notification in the outbox. The consumer reads "I've passed your question to the product team" **only if this transaction returned a gap id**. Otherwise the reply is "I don't have verified information about this right now".
9. **Learn.** When a manufacturer approves an answer in the inbox, it creates a `knowledge_record` (version 1) linked to the SKU. The next matching question retrieves it with no retraining. The full-text index updates on write, so there is no cache to clear. Embeddings, if used, are recomputed by a background job on approve. Archiving or editing a record changes what retrieval returns at once (Scenario F). Old answers keep pointing at the exact version they used.

**Provider.** Code goes through one wrapper (same shape as production `lib/ai/index.ts`), so the provider is a config choice. The choice of provider is yours (§9). Every call records model, tokens and estimated cost in `conversation_messages` and `ai_usage`.

**Background work.** There is no queue today. Proposal: `notifications` outbox + Vercel Cron every minute, with idempotency keys. No new infrastructure.

---

## 7. Security and data privacy considerations

- **Isolation (Scenario E).** Keep the service-role-only pattern, but every dashboard and API call goes through one `requireMembership(companyId, role)` helper. That helper takes the company from the signed-in user's membership, never from a URL parameter. The derive-and-refuse trigger is extended to the new tables. An automated test signs in as company A and tries company B's ids on every route. RLS policies for `authenticated` can come later. Today no browser talks to Supabase directly.
- **Bearer dashboard links.** Retire them after accounts arrive. They grant full dashboard access with no expiry and no identity.
- **Shared admin password.** Replace it with named Finde-staff accounts (`is_staff` on memberships, or a staff allowlist).
- **Prompt injection.** The model has no tools, the output is a strict JSON schema and only public approved knowledge goes in. Citations are verified in code, consumer text is never written into the knowledge base and answers are length-capped.
- **Data minimisation.** No IP stored (the address lives only in the limiter's memory, as today). No fingerprinting. The session id, if approved, is a random per-tab id, not a cookie and not stored across visits. Country/city come from the host's geo headers.
- **Contact details.** Optional and explicit. They are stored encrypted, in a separate table, deleted after the follow-up or after a fixed period, and never joined into analytics or exports.
- **Logging consumer questions.** The chat needs a one-line notice, and the privacy page needs an update. Questions may contain personal data the consumer typed. The inbox should show them, and retention should be bounded (for example 12 months). The privacy page wording needs legal review. No compliance claims will be made in the UI.
- **Uploads.** Images already pass a magic-byte check and a size cap. Document upload (PDF) adds parsing risk and needs a decision (§9). Proposal for the MVP: paste text and add URLs only.
- **Abuse.** Rate limits, the cap, "Dismiss as abusive" in the inbox, and no echo of consumer text on public pages.
- **Secrets.** All keys stay server-side in Vercel env. AI keys are never exposed to the client. `DEMO_SESSION_SECRET` should no longer protect customer data. Use a dedicated `CONTACT_ENC_KEY` instead.
- **Demo data.** Synthetic fairafric data shares the database with customer data. It is isolated by `company_id` and `kind`, but the spec says to isolate demo data. Option: move customers to their own Supabase project before the first *paying* customer (§9).

---

## 8. Proposed implementation sequence

Each step is one slice, in the established way of working: ADR + spec + tests first, smallest version, full suite green, then wait for "go".

| Phase | Slice | Main files and DB |
|---|---|---|
| 2 | 2a Accounts and memberships, signed-in org dashboard, staff console | Supabase Auth, `memberships`, `audit_log`, `proxy.ts`, new `app/(org)/…`, `/admin` |
| 2 | 2b Product identity fields, publish state, product media | migration on `skus`, `product_media`, admin and org product forms |
| 2 | 2c Knowledge records + FAQs + versions, public FAQ section | `knowledge_*`, `app/p`, `components/pilot/*` |
| 3 | 3a `/api/ask` runtime, retrieval, evidence gate, grounding check, chat UI on product page | `lib/productAgent/*`, AI wrapper, `ai_usage` |
| 4 | 4a Conversation log + gaps + grouping + notification outbox | `conversations`, `conversation_messages`, `knowledge_gaps`, `gap_events`, `notifications`, cron route |
| 4 | 4b Knowledge gap inbox | org dashboard |
| 5 | 5a Approve → knowledge, publish as FAQ, reopen, merge | inbox actions |
| 5 | 5b Optional consumer follow-up (after channel decision) | `follow_up_requests`, sender |
| 6 | 6a Analytics: performance, AI performance, consumer intelligence, knowledge coverage, date/campaign filters | `lib/pilotStats.ts` → `lib/orgStats.ts`, dashboard tabs, `interaction_events` |
| 7 | 7a Hardening: quotas, error reporting, CSV export, retention jobs, e2e scenarios A–I | tests, cron, export route |

Scenarios A–I each become an e2e test, written in the slice that makes it pass.

---

## 9a. Decisions recorded 2026-12-19

1. **Where it runs:** same repo, same Vercel `finde-demo`, same Supabase as the fairafric demo.
2. **AI provider:** Groq for now. It is called through its OpenAI-compatible HTTP API with `fetch`, so no new dependency is needed. Each customer can later decide on their own data layer and AI provider, so the provider stays behind one wrapper.
3. **Access model unchanged:** no self-serve accounts. Enterprise customers go through marketing. Finde demos the product (including a short YouTube walkthrough), then Finde staff set up each customer by hand in `/admin`. Customers keep the token dashboard link `/d/<token>`. Slice 2a (accounts) is **dropped** for now. Consequence: anyone holding a dashboard link can answer and approve knowledge gaps. That is accepted for demos and early customers, and revisited before scale.
4. **Customer follow-up:** deferred (slice 5b not built). The agent still logs the question and creates the gap.
5. **Billing:** to be discussed with each customer. No billing code. A per-company monthly AI cap is still built, to control Groq cost.

Defaults chosen for the remaining points (change any of them by saying so): new-gap notification = inbox only, no email; knowledge input = text and URLs, no PDF parsing; agent language = English; anonymous session = random per-tab id, no cookie; retention = conversations 12 months.

Progress: **2c (ADR 0017) and 3a (public product agent, ADR 0018) built, migrated and tested 2026-12-19. Next: 4a knowledge-gap inbox.** **2b built 2026-12-19** (ADR 0016, spec `docs/specs/platform-2b-product-identity.md`, migration `20261219120000_product_identity.sql` applied to the demo Supabase).

Revised sequence: 2b product fields and media → 2c knowledge and FAQs (edited in `/admin` by Finde staff) → 3a public agent → 4a gap logging → 4b inbox on the token dashboard → 5a approve-to-knowledge → 6a analytics → 7a hardening.

## 9. Outstanding product decisions (need your input)

1. **Where it runs.** (a) Continue in this repo, same Vercel `finde-demo` and same Supabase as the fairafric demo (fastest). (b) Same repo, but a new production Supabase project for customers, keeping the demo database separate. (c) Build inside the main Finde production app (it already has accounts and AI). *Recommendation: (b), before the first paying customer.*
2. **AI provider.** Groq `gpt-oss-20b` (already used and paid for in Finde production, cheapest), Anthropic Claude (e.g. Haiku 5.5, stronger at following "do not invent" rules), or OpenAI. Also: embeddings yes or no. *Recommendation: start without embeddings (full-text + trigram is enough at tens of records per product).*
3. **Sign-in method.** Email magic link or email + password. *Recommendation: magic link through Supabase Auth.*
4. **Who creates organisations.** Finde staff create the organisation and invite the owner, or open self-serve sign-up. *Recommendation: staff-created first.*
5. **Roles.** Owner / editor / viewer enough?
6. **Anonymous session id.** None (count only scans, views, conversations), or a random per-tab id with no cookie, kept for one visit. *Recommendation: per-tab id, needed for "unique sessions" and conversation grouping.*
7. **Follow-up channel.** Email first (which sender: Supabase SMTP, Resend or another), WhatsApp first, or defer 5b entirely.
8. **Manufacturer notification on a new gap.** Email to owners and editors, a daily digest, or inbox only.
9. **Document upload in the MVP.** Text and URLs only, or PDF parsing too.
10. **Billing.** No billing in the MVP (manual invoices), with only a per-organisation AI cap? Cap number per month?
11. **Agent language.** English only, or answer in the consumer's language?
12. **Existing pilot companies** (e.g. `sankofa-snacks`). Migrate them into accounts and keep their token links until then?
13. **Retention.** How long to keep conversation text and gaps (proposal: 12 months), and contact details (proposal: deleted after follow-up, max 30 days).
