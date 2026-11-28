# Slice 13 spec: data origin, connect prompts and the scan receipt

Implements [ADR 0013](../adr/0013-data-origin-and-onboarding.md).

## State

| Id | Behaviour |
|---|---|
| S-1 | `signState(flags, secret)` and `readState(token, secret)` round-trip any flags 0 to 255 |
| S-2 | A missing, malformed, tampered or out-of-range token reads as flags 0 |
| S-3 | `POST /api/demo-state` without a session returns 401 |
| S-4 | `welcome-done`, `connect-web` and `disconnect-web` set or clear one bit and keep the others; `restart` sets 0 |
| S-5 | The answer is 303 to `safeNext(next)`, with the cookie `finde_demo_state` (HttpOnly, SameSite Lax, Path `/`, 7 days) |
| S-6 | An unknown action returns 400 and sets no cookie |

## Welcome screen

| Id | Behaviour |
|---|---|
| W-1 | With flags 0, `/dashboard` shows the welcome screen, not the dashboard |
| W-2 | It lists what a scan records, what is never recorded and what can be connected |
| W-3 | "Open the dashboard" lands on the URL first asked for, query included, and the welcome does not show again |
| W-4 | `?intro=1` shows the welcome screen again; "Restart demo" shows it and locks the website again |

## Dashboard

| Id | Behaviour |
|---|---|
| O-1 | Rows "From your QR codes" (Scans, Feedback, Page views) and "Connected sources" (Website, pilot tiles), each with a line saying where its numbers come from |
| O-2 | Website not connected: the Website card, the shop KPI tile and the shop journey step show a lock and "Connect your website analytics…", and render no numbers |
| O-3 | "Connect website (demo)" unlocks all three; the Website card keeps "Synthetic data" and shows "Demo connection" with a Disconnect button |
| O-4 | `src=qr` hides the Connected sources row, the shop tile and the shop journey step, and shows a removable chip "QR data only" |
| O-5 | Pilot tiles say "Available in a pilot"; none can be connected in the demo |
| O-6 | `dashboard_summary` returns `scans.recentLive`: at most 5 live, non-bot scans, newest first, with ts, code label, SKU, campaign, market, device and language |
| O-7 | "What a scan records" shows the newest live scan's fields, or the field list with "Scan a code to see a real record" when there is none, plus the "never recorded" list |
| O-8 | All state changes work without JavaScript |

## Tests

- Unit `tests/unit/demoState.spec.ts`: S-1, S-2, flag helpers (S-4).
- Unit `tests/unit/dashboard.spec.ts`: `normalizeSummary` with and without `recentLive`; `headlineNumbers` and `journeySteps` with the shop step hidden; `filterChips` with `src=qr`.
- e2e `tests/e2e/demoState.spec.ts`: S-3, S-5, S-6, O-6 (a test scan shows in `recentLive` with device and language).
- Browser `tests/browser/onboarding.spec.ts`: W-1 to W-4, O-2, O-3, O-4, O-7.
- Existing browser tests: the sign-in helper sets welcome done and website connected (ADR 0013, decision 9).
