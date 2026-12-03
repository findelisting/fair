# Course showcase: Finde × fairafric

A slide deck that runs inside the demo app, built for a course presentation.
It tells the story of this project and has the live demo built in, so there is no switching between slides and the browser.

- **Live:** https://fairafric-demo.thefindeapp.com/showcase
- **Local:** http://localhost:3000/showcase
- **Spec:** [docs/specs/showcase.md](../specs/showcase.md)

## The project in short

**Problem.** fairafric, a chocolate brand made in Ghana, sells through shops and supermarkets. Once a bar leaves the shelf, the brand cannot see who scans it, where, or what people think of the taste and packaging.

**Solution.** One QR code on the pack. A scan records the product, campaign, market, time, device and language, then opens a product page and an anonymous feedback form. A dashboard shows scans and feedback per product, live. A product agent answers questions from the data and lists its sources.

**Tools.** GitHub (code, decisions, specs), Vercel (hosting, deploy on every push), Supabase (Postgres database in the EU), with Next.js, TypeScript, Tailwind CSS and Playwright.

## The slides

| # | Slide | Section |
|---|-------|---------|
| 1 | Title | Intro |
| 2–3 | The problem, and the rules to build within | The problem |
| 4–6 | The flow, what the shopper sees, what the brand sees | The solution |
| 7 | QR code and live counters | Live demo |
| 8–10 | Architecture, tools, way of working | How it is built |
| 11–14 | Key code: redirect, `record_scan` SQL, privacy, agent | Code |
| 15 | Numbers and acceptance criteria | Results |
| 16 | Lessons learned, with the ADR → spec → tests → code example | Lessons |
| 17 | Research, AI, data sources, use cases | What comes next |
| 18 | Questions | Thank you |

## Presenting

| Key | Action |
|-----|--------|
| → / Space / Page Down | Next slide |
| ← / Page Up | Previous slide |
| Home / End | First / last slide |
| F | Full screen |

The slide number sits in the URL (`/showcase#7`), so a reload keeps your place.
Every slide shrinks to fit the screen, so it works on a projector or a laptop with display scaling.

## Run it locally

Same setup as the demo (see the main [README](../../README.md) for environment variables):

```bash
npm install
npm run dev          # then open http://localhost:3000/showcase
```

A phone cannot reach `localhost`, so for the live scan use the deployed URL.

## How it is tested

The showcase is tested the same way as the fairafric demo: requirements are written first in a spec with IDs, each test names the requirement it covers, and test data cleans itself up.

### Automated tests

| Test | What it proves | File |
|------|----------------|------|
| SC-1 | `/showcase` is public, sets no cookie, shows the demo banner and the QR link | `tests/e2e/showcase.spec.ts` |
| SC-2 | `/api/showcase` returns only counts and recent events, never cached, no personal fields | `tests/e2e/showcase.spec.ts` |
| SC-3 | A scan of the demo code raises the live count within 10 seconds | `tests/e2e/showcase.spec.ts` |
| SC-4 | Keys and buttons change slides; the URL hash keeps the place after a reload | `tests/browser/showcase.spec.ts` |
| SC-5 | No slide is cut off at 1024×640, 1280×560 and 1440×900 | `tests/browser/showcase.spec.ts` |
| SC-6 | The live slide shows the QR code and real numbers | `tests/browser/showcase.spec.ts` |

Run only the showcase tests:

```bash
npx playwright test -c playwright.config.ts tests/e2e/showcase.spec.ts tests/browser/showcase.spec.ts --no-deps
```

Or the full suite, with type and lint checks:

```bash
npm run typecheck
npm run lint
npm run test:unit
npm run test:e2e
```

The test scan in SC-3 is tagged (`accept-language: x-e2e`), and the global teardown deletes it, so test data never reaches the dashboard.
**Never run the tests after the final reset on presentation day:** the teardown also deletes page views created during the run.

### Test it by hand (before presenting)

1. Run `npm run reset` so the live counters start low.
2. Open the live URL on the presentation laptop and press F for full screen.
3. Step through every slide and check nothing is cut off on that screen.
4. On slide 7, scan the QR code with a phone. The product page opens, and the "Live scans" number goes up and glows within about 3 seconds.
5. On the phone, tap "Give feedback" and send an answer. "Live feedback" goes up.
6. Click "Open the full dashboard", sign in with the demo password, and check the scan and feedback appear there too.
7. If you tested in step 4–5, run `npm run reset` again.

## Deploy

Push to `main` on GitHub. Vercel builds and deploys automatically; the page is live about a minute later.

## Files

| File | Role |
|------|------|
| `app/showcase/page.tsx` | All slides (server-rendered) |
| `components/showcase/Deck.tsx` | Slide shell: keys, buttons, hash, fit to screen |
| `components/showcase/LiveCounter.tsx` | Live counters, polls every 3 s |
| `app/api/showcase/route.ts` | Public counts API, rate limited, no-store |
| `lib/showcaseData.ts` | Database queries for the counters |
| `lib/showcaseCode.ts` | Code excerpts shown on the code slides |
| `public/showcase/` | Screenshots used on slides 5 and 6 |
| `docs/specs/showcase.md` | Requirements and test map |
