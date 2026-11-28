# ADR 0013: Data origin, connect prompts and the scan receipt

- Status: Accepted (2026-11-28)
- Date: 2026-11-28
- Scope: `/dashboard` only. Slice 13 of the follow-up work. Slice 14 (agent permissions and guided chat) builds on the state cookie decided here.
- Spec: [docs/specs/slice-13-data-origin.md](../specs/slice-13-data-origin.md)

## Context

Feedback from the user after the ADR 0012 redesign:

1. The dashboard does not show that two kinds of data meet in one place: data Finde collects itself from the QR codes (scans, feedback, Finde's own pages), and data that needs a connection to fairafric's systems (website analytics, shop, social). Every panel looks the same, so the page reads as "a lot of information".
2. The connected sources should look connectable. A panel that is not connected should be greyed out and say "Connect your website data".
3. Nobody is told what one scan actually records, or what it never records.

We compared two places to keep the demo state (welcome screen seen, website connected):

- **Option A: a signed cookie** (chosen by the user, 2026-11-28). Per browser, a "Restart demo" button resets it, no migration, a client looking at the dashboard on their own phone does not change the presenter's screen.
- **Option B: a database row.** `npm run reset` would clear it and every device would share it, but it needs a migration and RLS, and one click on any device changes every screen.

### Stress test of option A

| # | Finding | Effect if ignored | Fix (see Decision) |
|---|---|---|---|
| 1 | **Existing tests assume a connected website** and no welcome screen | About 20 dashboard tests fail or test the wrong screen | The sign-in test helper also sets the state through the real endpoint (welcome done, website connected); new tests start from the default state (decision 9) |
| 2 | **Hover-only text** ("Connect your website data" on hover) | Invisible on a phone, a projector touch screen and for keyboard users | The text is always visible on the locked panel; hover only adds emphasis (decision 5) |
| 3 | **Greyed-out real numbers** | Blurred numbers can be read in the page source, and a "not connected" panel that holds data is not honest | A locked panel renders no numbers at all, only a plain outline (decision 5) |
| 4 | **Cookie tampering or an old cookie format** | A crash, or a state nobody chose | The cookie is signed with the session secret; anything that does not verify means the default state, never an error (decision 1) |
| 5 | **A new browser always shows the welcome screen** | The presenter is surprised mid-demo, or skips it by accident | It is the intended first screen. README and DEMO_SCRIPT say "Restart demo" before each run; "About the data" reopens it without a reset (decision 3) |
| 6 | **Deep links** (agent question links, filters) open the welcome screen first | The link target is lost | The welcome form carries `next`, so "Open the dashboard" lands on the original URL (decision 3) |
| 7 | **`npm run reset` does not clear the cookie** | The presenter resets the data and expects a fresh screen | README says reset clears data, "Restart demo" clears the screen state; both are listed together (decision 2) |
| 8 | **The scan receipt needs device and language**, which the summary does not return | The receipt shows only SKU, market and campaign, which hides the point | `dashboard_summary` gains `scans.recentLive` (last 5 live scans); `normalizeSummary` treats it as empty when an older database lacks it (decision 6) |
| 9 | **Privacy wording** "We never collect your IP address" | False: the redirect uses the address in memory for one minute to stop abuse | Wording: "IP address: used for one minute to block abuse, never stored" (decision 7) |
| 10 | **"QR data only" hides numbers** a viewer expects to see, like shop clicks | The KPI row looks broken | The filter shows a chip "QR data only"; the hidden tile and journey step are left out, not shown as zero (decision 4) |
| 11 | **Connect without JavaScript** | The demo breaks on a locked-down laptop | All state changes are plain form POSTs with a 303 back (decision 2) |
| 12 | **Pilot sources look connectable but are not** | The client thinks Shopify is wired up | Pilot tiles say "Available in a pilot" and keep the existing "Request" flow; only the website has a demo connection (decision 5) |

## Decision

1. **State cookie.** `finde_demo_state`, value `s1.<flags>.<signature>`. `flags` is an integer 0 to 255: bit 1 welcome seen, bit 2 website connected. Slice 14 adds agent bits. The signature is HMAC-SHA256 of `state.s1.<flags>` with `DEMO_SESSION_SECRET`. HttpOnly, SameSite Lax, Path `/`, 7 days, Secure in production. Missing or invalid means flags 0: welcome screen, website not connected. The cookie holds no identity.
2. **State endpoint.** `POST /api/demo-state`, behind the gate, form fields `action` and `next`. Actions: `welcome-done`, `connect-web`, `disconnect-web`, `restart` (flags 0). Answer: 303 to `safeNext(next)`. Unknown action: 400. `Cache-Control: no-store`.
3. **Welcome screen.** `/dashboard` shows it in place of the dashboard while bit 1 is not set, or with `?intro=1`. Three columns: "What a scan records", "What we never record", "What you can connect". One button, "Open the dashboard", keeps the original URL. The top bar gets "About the data" (opens `?intro=1`) and "Restart demo" (POST `restart`).
4. **Rows by origin.** Order: filters and source map, Overview, "From your QR codes" (Scans, Feedback, Page views; tagged "Collected by Finde"), "Connected sources" (Website and pilot tiles), Product agent, Ideas, Data sources. A filter `src=qr` ("QR data only" chip) hides the Connected row, the shop KPI tile and the shop journey step. `src` is a page parameter only; the API ignores it.
5. **Locked website.** While bit 2 is not set, the Website card, the shop KPI tile and the shop journey step show a lock, the visible text "Connect your website analytics to see sessions, video plays and shop clicks per bar", and a "Connect website (demo)" button. No numbers are rendered. Once connected, the card works as before, still labelled "Synthetic data", with a line "Demo connection" and a "Disconnect" button. Pilot sources (Shopify, GA4, social, YouTube, retail, newsletter) show as small greyed tiles marked "Available in a pilot".
6. **Scan receipt.** `dashboard_summary` gains `scans.recentLive`: the last 5 live, non-bot scans in the selection, each with time, code label, SKU, campaign, market, device type and language. The live status line gets a "What a scan records" button that opens a panel: the newest live scan's fields, or the field list with "Scan a code to see a real record" when there is none.
7. **"Never recorded" list.** Name, email, phone number, IP address (used for one minute to block abuse, never stored), precise location (the market comes from the printed code), cookies or trackers on the shopper pages.
8. **Info lines.** Each row header says where its numbers come from ("Counted when someone scans a code on pack" / "Comes from your own systems once connected"). No extra tooltip icons on every number.
9. **Tests.** The helper `signInContext` also posts `welcome-done` and `connect-web`, so existing tests see today's dashboard. New tests cover the default state.

## Not done, and why

- **A multi-step walkthrough** (next, next, next): the demo is presenter-led and 10 minutes long. One screen gives the same message in less time.
- **Agent questions that depend on the website**: none of today's four questions uses website data, so nothing locks. Slice 14 adds agent permissions per data scope.
