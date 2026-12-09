# ADR 0015: Pilot companies in the demo app

Status: Accepted, 2026-12-02. Steps 1 to 4 built (database, company input, hosts and dashboard link, admin form).

## Context
The user wants to offer a free pilot to companies they meet, one at a time. Each company gets `<slug>.thefinde.com`, real QR codes for its products and a dashboard of real data only. Scans come from the company itself while it tests. The user wants as little setup work as possible.

## Decisions
1. **One app.** Pilot companies live in this repo, on the same Vercel project and the same Supabase project as the fairafric demo. A separate repo was tried and dropped the same day: with a shared database and deployment it only adds drift.
2. **fairafric is the demo company** (`companies.kind = 'demo'`) and the only one with synthetic data. Pilot companies (`kind = 'pilot'`) hold real data only.
3. **`company_id` on every catalogue and event table.** Existing rows were backfilled to `fairafric`. Catalogue tables default to `fairafric`, so `seed_demo` and today's app code work unchanged.
4. **Event rows take their company from what they point at** (SKU, then collection, then campaign), via the `set_event_company` trigger. A `company_id` that does not match is refused, and a row that points at nothing is refused. One company's scans, feedback, page views or clicks can never land in another company's data, whatever the app sends.
5. **Markets stay shared.** They are country codes, used by every company.
6. **Demo reset touches fairafric only.** `reset_demo` deletes fairafric rows (no more `truncate`), then reseeds. `replace_synthetic` is limited to fairafric. Pilot data survives every reset.
7. **Agent counting functions take `p_company`**, default `'fairafric'`. `dashboard_summary` and `agent_themes_for_sku` already filter by SKU or collection id, so they needed no change.
8. **Coarse location on scans:** `country` (ISO alpha-2) and `city`, filled from the host's geo headers in step 4. No IP, no GPS.
9. **`clicks` table** for outbound clicks from Finde product pages, filled from step 4.
10. **Dashboard access by token, no password.** `companies.dashboard_token_hash` stores the SHA-256 of a random link token; the token itself is never stored. Used from step 3.
11. SKU, collection, campaign and code ids stay globally unique. `company:add` (step 2) prefixes pilot ids with the company slug.

## Verification
- `npm run check:companies`: 10 checks in one rolled-back transaction (safe during a live demo).
- `npm run check:rls`: the new tables and functions are locked down like the rest.
- Unit tests and the end-to-end suite pass unchanged.

## Incident during rollout
The first version of the trigger read `new.collection_id` directly. `feedback` has no such column, so saving feedback failed on the live demo for about two minutes, until migration `20261202120200_set_event_company_fix.sql` was applied. The fix reads the row through `to_jsonb(new)`. `check:companies` now covers feedback inserts.

## Step 2: company config and `company:add`
12. **One folder per company.** `companies/<slug>/company.json` (validated by `lib/companyConfig.ts`); images and logo in `public/companies/<slug>/`. The folder name is the subdomain. Reserved names (`fairafric`, `www`, `app`, `api` and others) are refused.
13. **`npm run company:add -- <slug> [--new-link]`** validates the file, listing every problem at once, then calls `upsert_company()`, which writes everything in one transaction. It refuses fairafric, and refuses any id that already belongs to another company. It is safe to run again. Products removed from the file are switched off, never deleted.
14. **Codes that go straight to the brand.** New `target_type = 'brand'` with `codes.target_url` (https only). `"qr": "finde"` (the default) opens the Finde product page with feedback. The redirect uses `target_url` from step 4.
15. **Dashboard link.** It is made on the first run, or with `--new-link`, which also cuts off the old link. The database keeps only the SHA-256 of the token. The link is saved in `companies/<slug>/dashboard-link.txt`, which git ignores.
16. **QR output.** `companies/<slug>/qr/<code>.svg` (with the company logo in the centre when there is one) and a printable `qr-sheet.html`. Both are git-ignored and rebuilt on every run. The codes point to `PILOT_QR_BASE_URL`, or `PUBLIC_BASE_URL` when that is not set.
17. **Env:** `PILOT_DOMAIN` (default `thefinde.com`) for company subdomains; `PILOT_QR_BASE_URL` for the address inside the QR codes.

## Step 3: pilot hosts and the dashboard link
18. **The proxy now runs on every page and API request** (static files excluded). `lib/pilotHost.ts` reads the Host header. `<slug>.<domain>` is a pilot host when the domain is in `PILOT_DOMAINS` (default `thefinde.com`; `localhost` is added outside production) and the slug is valid and not reserved. Every other host is the fairafric demo, with the same password gate on the same paths as before.
19. **What a pilot host serves.** `/` is rewritten to the company home (`/co/<slug>`). `/d/`, `/r/`, `/p/`, `/f/`, `/c/`, `/o/` and `/code-inactive` pass through. Everything else answers 404, so the fairafric dashboard, login and APIs never show there. `/d/` and `/co/` answer 404 on the demo host.
20. **The proxy passes the company in `x-finde-company`.** Any incoming copy of that header is removed first, so a visitor cannot choose a company.
21. **Dashboard link check.** The token must be 32 base64url characters, its SHA-256 must match a pilot company, and that company must be the host's company. Otherwise the page answers 404, the same as a page that does not exist. `/d/` responses send `Referrer-Policy: no-referrer` and `Cache-Control: no-store`.
22. **The banner** reads the header: "Finde pilot · real data from your QR codes only" on pilot hosts, "Demo prototype, synthetic data" everywhere else.
23. **The dashboard frame** has six tabs with empty states and a live scan count, and refreshes every 5 s while visible. The tab contents come in step 6.
24. **Tests:** `tests/unit/pilotHost.spec.ts` (host parsing, routes, unchanged gate paths) and `tests/e2e/pilot.spec.ts` (a throwaway company: home, dashboard, scan count, 404 cases, header spoofing, demo unchanged).

## Step 4: admin form (replaces the JSON file and `company:add`)
The user asked for a form instead of a file and a command. Decisions 12, 13, 15 and 16 are replaced as follows. Decision 14 (codes that go straight to the brand site) stays in the database but is not offered: every code opens the Finde product page.

25. **`/admin`** (list), **`/admin/new`**, **`/admin/<slug>`** and **`/admin/<slug>/edit`** sit behind the demo password (`isGatedPath`). Every server action checks the session again. On pilot hosts `/admin` answers 404.
26. **Form fields:** company name, subdomain (made from the name, at most 20 characters, fixed after creation), website (a bare domain gets `https://`), country, brand colour, optional logo. Per product: name, optional size, optional product page link (defaults to the website), optional short text, photo. Problems are keyed by field and shown next to it. Text is validated before any upload.
27. **Photos:** shrunk in the browser (longest side 1600 px, logo 600 px, WebP), then uploaded to the public bucket `pilot-images/<slug>/<uuid>.<ext>`. The server checks the first bytes of each file (JPEG, PNG or WebP only), at most 2 MB. Server action body limit: 4 MB. CSP `img-src` adds the Supabase origin. Photos no product uses any more are deleted after each save.
28. **Product ids** come from the product name, fit `<slug>-<id>` into 32 characters, and are kept on edit, so printed codes keep working. A removed product's code is switched off, and its scans stay.
29. **Dashboard link:** its SHA-256 is checked as before, and it is also stored AES-256-GCM-encrypted with a key derived from `DEMO_SESSION_SECRET`, so the admin page can show it again. "Make a new link" replaces both.
30. **Subdomain:** on creation, `<slug>.thefinde.com` is added to the demo Vercel project through the Vercel API (`VERCEL_TOKEN`, `VERCEL_PROJECT_ID`, optional `VERCEL_TEAM_ID`). Without those, the company page names the domain to add by hand. The company page shows the live domain state and has a retry button.
31. **QR codes** on the company page point to `https://<slug>.thefinde.com/r/<code>`, with SVG download and a print layout.
32. **Pause and resume** switch the company and all its codes. **Delete** needs the exact subdomain typed in; it calls `delete_company()`, removes the photos and the Vercel domain.
33. **Tests:** `tests/unit/companyConfig.spec.ts` and `tests/browser/admin.spec.ts` (create with photo, dashboard on the subdomain, duplicate subdomain, edit, pause, new link, delete).

## Step 5: shopper flow on the company subdomain

- `/r/<code>` stores the scan with `country` and `city` from the Vercel geo headers (`x-vercel-ip-country`, `x-vercel-ip-city`). The raw IP address is never stored. The redirect for a pilot code goes to that company's own subdomain, also when the code is scanned through another host. If the database is slow, a pilot code waits for it instead of falling back to "code not active", because pilot codes have no fallback list in code.
- On a pilot host, `/p/<sku>`, `/f/<sku>` and `/f/<sku>/thanks` render the pilot version: photo, name, size, short text, "Give feedback" and "Visit <website>". The products come from the database and belong to the host company only. fairafric products and collections answer 404 there, and pilot products answer 404 on the demo host.
- The pilot feedback form has stars 1-5 and an optional comment. It has the same protections as the fairafric form: honeypot, rate limit, one answer per form token, and contact details in the comment replaced by `[removed]`. Campaign and market come from the product's code in the database, never from the URL.
- After a JavaScript submit, the form moves the browser to the thank-you page itself. A redirect from the Server Action would render the page inside the action request, and that request does not carry the proxy's company header, so the page showed 404. Without JavaScript the action still answers with a normal redirect. `hostCompanyId()` also reads the Host header directly as a second source.
- `/o/<sku>` counts a "Visit website" click in `clicks` (bots and rate-limited requests are forwarded but not counted) and redirects to the product link, or else the company website, with `utm_source=finde&utm_medium=qr&utm_campaign=<campaign>&utm_content=<sku>`. Existing `utm_*` values are kept. With these tags the company's own analytics show Finde traffic without any setup.
- The banner on `/admin` reads "Finde admin · pilot companies" (proxy header `x-finde-area`, removed from incoming requests).
- Tests: `tests/unit/redirect.spec.ts` (U-RD-P1 to P4), `tests/unit/utm.spec.ts`, `tests/browser/pilotShopper.spec.ts` (B-SH-1 to 7, including feedback with JavaScript off).

## Step 6: dashboard tabs with real data

- `lib/pilotStats.ts` (pure, unit-tested) computes every number from the company's own live rows. `pilotRows()` in `lib/pilotCompany.ts` reads them: scans without bots, feedback, clicks and page views, at most 10,000 newest rows per table. There is no synthetic data and there are no estimates.
- Overview: scans, feedback answers, average rating, website clicks, scans per day for the last 30 days, and a product table.
- QR data: scans per product, device, country and city; star ratings; comments (newest 50).
- Connected: no connector. It shows the company's UTM-tagged link and where to find `finde / qr` in GA4 and Plausible. A "Request a connector" mail button shows only when `PILOT_CONTACT_EMAIL` is set; otherwise the text says to ask the Finde contact.
- Agent: "Not enough data yet" below 20 scans. From 20 scans, three prepared questions are answered by code, not by an AI model. Each answer lists its source table, row count and date range.
- Ideas: empty until there is data. Rules: a product with at least 3 ratings and an average below 3.5 or at or above 4.5, and fewer than 10% feedback answers per scan from 20 scans. Each idea is labelled "Hypothesis, not validated" and states its basis.
- Sources: row count and last update per table.
- Tests: `tests/unit/pilotStats.spec.ts` (PS-1 to PS-4); `tests/browser/pilotShopper.spec.ts` B-SH-4 checks the dashboard after a real scan, feedback and click.

## Addendum 2026-12-09: guided scan flow

**Context.** The pilot product page was static: a photo and two buttons. A scan is the brand's first moment with a shopper, and it should feel alive.

**Decision.**
- `/p/<sku>` on a pilot host renders `components/pilot/ScanFlow.tsx`. It opens with an animated intro: the logo, a ring in the brand colour, and "Thanks for choosing <product>". The intro moves on by itself after about 2.6 s, or sooner on a tap.
- Next comes one card per step the company switched on, in a fixed order:
  - story: photo, name and text;
  - rate: stars pop in, then an optional comment box with "Skip comment, send stars";
  - video: a link to the company's own video;
  - shop: the website or product page.
- A closing card ends the flow. A progress bar, Back and Skip appear on every card.
- New columns, from migration `20261209120000_pilot_flow.sql`:
  - `companies.flow_steps` (default: all four steps) and `companies.video_url`.
  - Both are set in the admin form under "Scan experience".
  - A step without its data drops out: no video link means no video card.
- Video, revised the same day at the user's request, because leaving for YouTube broke the flow:
  - YouTube and Vimeo links play inside the video card, so "Next" carries on. `lib/videoEmbed.ts` turns the link into a player address.
  - The player loads only after the shopper taps play. Before that, the card shows the product photo and nothing is fetched from the video site.
  - YouTube plays from `youtube-nocookie.com`, and Vimeo with `dnt=1`.
  - The CSP `frame-src` allows only those two player origins. `frame-ancestors 'none'` stays.
  - A play is counted by a same-origin `POST /v/<sku>` (`clicks.target = 'video'`).
  - Any other link opens in a new tab through `GET /v/<sku>`, which counts and redirects with the same bot and rate rules as `/o/<sku>`.
  - Nothing is hosted here.
  - This departs from the fairafric demo scope (no embedding there): the fairafric pages embed nothing.
- The dashboard counts video clicks apart from website clicks.
- The rating posts to the existing `submitPilotFeedback`. The form field `stay=1` returns `{ status: 'saved' }` instead of the thank-you redirect, so the flow continues in place.
- Without JavaScript, a `<noscript>` block hides the flow and shows the old product page. Its feedback link goes to `/f/<sku>`, which still works without JavaScript.
- With `prefers-reduced-motion`, every animation is switched off (the `.flow-*` classes in `app/globals.css`). Each element is styled in its final state, so nothing is hidden.

**Consequence.** Ratings given inside the flow do not record a "feedback" page view, because `/f/<sku>` is not opened. The dashboard's feedback-page views therefore count only the no-JavaScript path.
