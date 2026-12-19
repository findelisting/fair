# Finde × fairafric demo prototype

A clickable sales demo: a QR code on the pack opens a product page, every scan and feedback answer is recorded per SKU, campaign and market, and a dashboard with a product agent shows what the data says. It is a prototype for a sales conversation, not production software. Scope: [SPEC.md](SPEC.md). Plan: [BUILD_PLAN.md](BUILD_PLAN.md). Decisions: [docs/adr](docs/adr).

> Status (2026-12-03): slices 0 to 8, 10, 11, 13 and 14 are built. Pilot companies (ADR 0015) are built; see [Pilot companies](#pilot-companies-set-up-a-company-in-5-minutes).

> Course showcase: a slide deck about this project runs at `/showcase`, with a live scan demo built in. How to present, run and test it: [docs/showcase/README.md](docs/showcase/README.md).

## Stack

Next.js 16 (App Router) · React 19 · TypeScript · Tailwind · Supabase Postgres (separate demo project, EU) · Vercel (region `dub1`) · Playwright for all tests.

What is real and what is mocked:

| Real | Synthetic or static (labelled in the UI) |
|---|---|
| QR redirect `/r/<code>` and the scan log | 60 days of scan, page-view and feedback history |
| Product, collection and feedback pages | Website metrics (sessions, page views, video plays, shop clicks) |
| Feedback form (no names, no contact details) | Competitor references (with source and date) |
| Dashboard and agent counts over live + synthetic data | Hypotheses and packaging ideas ("not validated") |

No video is hosted, no cookies or trackers are set on public pages, and no external AI model is called.

## Requirements

- Node.js 24 and npm.
- A Supabase project used only for this demo. Never point this app at Finde production.
- The Supabase CLI is run through `npx` by `npm run db:push`; no global install needed.
- On Windows the native Next.js compiler may be blocked; Next falls back to WASM automatically. Keep `next.config.ts` free of local imports.

## Install

```bash
npm install
npx playwright install chromium   # only for the browser tests
cp .env.example .env.local
```

## Environment variables

Set in `.env.local` (local) and in Vercel **production** settings (deploy). All are server-only.

| Variable | What it is | Needed for |
|---|---|---|
| `SUPABASE_URL` | Demo project URL | App, scripts, tests |
| `SUPABASE_SERVICE_ROLE_KEY` | Secret key (`sb_secret_...`) | App, scripts, tests |
| `DEMO_SUPABASE_PROJECT_ID` | Project ref; scripts refuse to run if it does not match `SUPABASE_URL` | Scripts, tests |
| `SUPABASE_DB_URL` | Session pooler connection string (not the direct `db.<ref>` host) | `npm run db:push` and `npm run check:rls`, local only |
| `PUBLIC_BASE_URL` | Public origin, e.g. `https://fairafric-demo.thefindeapp.com`. For redirects, it must also be in `ALLOWED_ORIGINS` in `lib/redirect.ts` | QR codes and redirects |
| `DEMO_DASHBOARD_PASSWORD`, `DEMO_SESSION_SECRET` | Dashboard gate. Password at least a few words or random; secret at least 16 characters. Use different values in Vercel than locally | App |

## Run

```bash
npm run db:push   # apply supabase/migrations to the demo project (once, and after new migrations)
npm run seed      # catalogue + synthetic history
npm run dev       # http://localhost:3000
```

Dashboard: `http://localhost:3000/dashboard`, sign in with `DEMO_DASHBOARD_PASSWORD`. One bar and All bars views, market and campaign filters that apply on change, numbers refresh every 5 seconds, a Data sources drawer, and the product agent with four prepared questions.

The Dark 92% page links "Shop" to fairafric's shop and "Watch the story" to their YouTube video (`lib/brandLinks.ts`). Other bars show labelled demo buttons.

Try a code: open `http://localhost:3000/r/d92-at`. It records a scan and redirects to the Dark 92% product page.

Demo codes (fixed, survive every reset): `d92-at`, `oat-de`, `haz-ch`, `fb-d92` (feedback form), `vc-de` (collection).

Printable QR sheet: `/dashboard/codes`, behind the dashboard password. Codes printed from localhost point nowhere for others; print from the deployed URL. To put a logo in the centre of the codes, save the client's file as `public/brand/fairafric-logo.svg`.

## Seed and reset

| Command | What it does |
|---|---|
| `npm run seed` | Upserts the catalogue (SKUs, collection, markets, campaigns, codes), then replaces all synthetic rows with fresh history ending today (Europe/Berlin). Live scans and feedback are kept. Safe to run more than once |
| `npm run reset` | Deletes **all** demo data, live included, then seeds again. Use before a demo |
| `npm run check:rls` | Proves the public roles (`anon`, `authenticated`) can read, write and call nothing: checks every table and function, all inside a transaction that is rolled back |

Synthetic data ages: its last day is the day you seed. Reset the day before a demo.

**Screen state is separate from data.** The welcome screen, the demo website connection and the agent access are kept per browser in a signed cookie (ADR 0013), not in the database, so `npm run reset` does not touch them. Click **Restart demo** in the dashboard's top bar before each run: the welcome screen comes back, the website is locked again and the agent asks for access again (ADR 0014). **About the data** reopens the welcome screen without resetting anything.

Both scripts refuse to run unless `SUPABASE_URL` belongs to `DEMO_SUPABASE_PROJECT_ID`.

## Tests

```bash
npm run typecheck
npm run lint
npm run test:unit    # pure logic, no server, no database
npm run test:e2e     # HTTP tests (project e2e) and Chromium tests (project browser) against a dev server
```

Slice 10 hardening checks (banner, noindex, no cookies, no third-party requests, no video, no contact fields, no secrets in the browser) run inside `test:unit` and `test:e2e`. The manual checklist is [docs/LABEL_AUDIT.md](docs/LABEL_AUDIT.md).

`test:e2e` starts its own dev servers on ports 3100 (normal) and 3101 (database switched off). It writes test scans to the demo database and deletes them afterwards.

**Never run `npm run test:e2e` on demo day after the final reset.** Its cleanup deletes live page views created since the run started.

## Deploy (Vercel + Supabase)

1. Apply migrations: `npm run db:push`.
2. In Vercel, set Framework Preset to **Next.js** and the environment variables above for **production only** (not `SUPABASE_DB_URL`). Production Branch is `main`; pushing to `main` deploys. Variables apply only after a new deploy.
3. Attach `fairafric-demo.thefindeapp.com`, check HTTPS, and check functions run in `dub1`.
4. Turn on deployment protection for preview deployments.
5. Deploy, then run `npm run reset` locally against the demo project.
6. Print the QR sheet from the deployed URL and scan each code with a phone.

Full steps: BUILD_PLAN.md slice 12. Demo flow: [DEMO_SCRIPT.md](DEMO_SCRIPT.md). Criteria: [ACCEPTANCE.md](ACCEPTANCE.md).

## Pilot companies: set up a company in 5 minutes

The same app also runs free pilots for other companies (ADR [0015](docs/adr/0015-pilot-companies.md)). Each company gets `<slug>.thefinde.com`, real QR codes, a Finde product page with a feedback form, and a dashboard with **real data only**. fairafric stays the only company with synthetic data. Same repo, same Vercel project, same Supabase project.

### One-time setup

1. Apply the migrations: `npm run db:push`. This creates the `companies` table, the `clicks` table and the public storage bucket `pilot-images` (JPEG, PNG, WebP, at most 2 MB).
2. Run `npm run check:companies`. It runs 10 checks inside one transaction and rolls it back, so it is safe at any time, also during a live demo.
3. In Vercel, attach the wildcard domain `*.thefinde.com` to the demo project, or add each company subdomain one by one (step 4 below does this for you when the token is set).
4. Set these extra variables in Vercel **production** (and in `.env.local` if you want the same behaviour locally):

| Variable | What it is | If missing |
|---|---|---|
| `VERCEL_TOKEN` | Vercel access token with access to the demo project | The company page shows the subdomain to add by hand in Vercel |
| `VERCEL_PROJECT_ID` | ID of the demo Vercel project | Same as above |
| `VERCEL_TEAM_ID` | Team ID, only when the project belongs to a team | Calls go to the personal account |
| `PILOT_DOMAINS` | Pilot domains, comma-separated. The first one is used for new subdomains and QR codes | `thefinde.com` |
| `PILOT_CONTACT_EMAIL` | Address for the "Request a connector" button on the Connected tab | The tab tells the company to ask their Finde contact |

`DEMO_SESSION_SECRET` also encrypts the dashboard links, so the admin page can show them again. Changing it makes stored links unreadable: use **Make a new link** on each company page afterwards.

### Add a company

1. Open `/admin` on the demo host (for example `https://fairafric-demo.thefindeapp.com/admin`) and sign in with the demo password.
2. Click **New company** and fill in:
   - Company name. The subdomain is made from it (at most 20 characters) and cannot be changed later.
   - Website (a bare domain gets `https://`), country, brand colour, optional logo.
   - One or more products: name, photo, optional size, optional product page link (defaults to the website), optional short text.
   - Per product, under **More details** (ADR 0016): brand (empty = company name), variant, category, GTIN/barcode (checked with the GS1 check digit, never shown publicly), up to 4 extra photos and up to 4 extra links with a label.
   - **Published** (on by default). Off = draft: the product page is hidden and its QR code shows "code no longer active" and records nothing, until you publish. The code address never changes.
3. Save. Photos upload one at a time first (so a big save never passes Vercel's 4.5 MB request limit), then the app checks the text, creates the company and its QR codes, makes the dashboard link and adds `<slug>.thefinde.com` to Vercel.
4. On the company page:
   - **Subdomain** shows the Vercel state. If it is not live yet, click **Add to Vercel**, or add the domain by hand when the Vercel variables are not set.
   - **Dashboard link** is the private link `https://<slug>.thefinde.com/d/<token>`. Send it to the company. Anyone with the link can see the dashboard, and there is no password. **Make a new link** if the old one leaked; the old one stops working.
   - **QR codes**: one per product, pointing to `https://<slug>.thefinde.com/r/<code>`. Print them or download the SVG.
5. Scan one code with a phone. You should see the product page, and the scan on the dashboard within 10 seconds.

Edit the company later from its page. **Pause** stops the codes recording (they show "code no longer active"); the dashboard keeps working. **Delete** removes the company, every scan, answer and click, its photos and its subdomain. It cannot be undone, and printed codes stop working.

### Knowledge & FAQs (ADR 0017)

In **Admin**, open a pilot company and choose **Knowledge & FAQs**. Select the products, enter a question, answer and source, then choose **Public**, tick **Show as a public FAQ** and click **Approve**. AI use has its own checkbox.

Saving a draft, submitting for review or archiving removes the current answer from all linked product pages. Expand **Version history** to review earlier answers. See [slice 2c](docs/specs/platform-2c-knowledge.md).

### What the shopper and the company see

- Scan: `/r/<code>` stores the product, time, device type, language, country and city (from Vercel's geo headers). The IP address is never stored. Bots are kept out of the counts.
- Product page: photo, brand, name, variant, short text, extra photos and links, **Give feedback** and **Visit website**. An extra link goes through `/o/<sku>?to=<n>` and is counted as a link click. The website click goes through `/o/<sku>`, is counted, and adds `utm_source=finde&utm_medium=qr&utm_campaign=<campaign>&utm_content=<sku>`, so the company's own analytics show Finde traffic without setup.
- Feedback: stars 1 to 5 and an optional comment. No name or contact fields; emails, links and long numbers in comments are replaced by `[removed]`.
- Dashboard tabs: Overview, QR data, Connected, Agent (answers from 20 scans, with sources), Ideas (labelled "Hypothesis, not validated"), Sources. Every tab is empty until real data arrives.

### Product AI agent (ADR 0018)

- Off by default. Switch it on per company on its admin page (**Product AI agent**). The page also shows this month's AI answers used against the cap (default 300 a month).
- Shoppers tap **Ask about this product** on the product page. No account, no cookie, nothing personal is asked or stored, and questions are not saved yet (that comes with the knowledge-gap inbox).
- Answers come only from knowledge records that are **approved, public and allowed for AI** (Knowledge & FAQs) and linked to that product. Each answer lists the records it used. Internal, draft, pending and archived records are never read.
- With no good match, for a sensitive question (allergens, health, children, safety, certification) without a strong ingredients, safety or FAQ record, or when the AI is down or the cap is reached, the agent says it has no verified information. It never guesses.
- Needs `GROQ_API_KEY` (see `.env.example`). Without it the agent always gives that fallback. Tests use a fake model (`AGENT_PROVIDER=fake`, never on Vercel production).

### Try it locally

Subdomains of `localhost` work outside production. Run `npm run dev`, create a company at `http://localhost:3000/admin`, then open `http://<slug>.localhost:3000`. The company page links to the local address.

### Safety

- `npm run reset` and `npm run seed` touch only fairafric rows once pilot data exists. Pilot data is never reset by these scripts.
- A company's dashboard link opens only that company's data. Pilot products answer 404 on the demo host, and fairafric products answer 404 on pilot hosts.
- Tests: `tests/unit/companyConfig.spec.ts`, `pilotHost.spec.ts`, `pilotStats.spec.ts`, `utm.spec.ts`, `tests/e2e/pilot.spec.ts`, `tests/browser/admin.spec.ts`, `tests/browser/pilotShopper.spec.ts`.
