# Spec: course showcase (/showcase)

Status: built 2026-12-03. Not part of the fairafric sales demo (SPEC.md); it is the course presentation of this repo.

## 1. Purpose

A slide deck that runs inside the app, so the live demo is one slide away from the story.
Audience: tutors and classmates. About 10 minutes, then a code walkthrough.

## 2. Requirements

| ID | Requirement |
|----|-------------|
| R-1 | `/showcase` is public: no password and no cookie set. |
| R-2 | The demo banner ("Demo prototype, synthetic data") shows on top, as on every page. |
| R-3 | Slides change with the arrow keys, space, Page Up/Down, Home and End, and with the on-screen buttons. F toggles full screen. |
| R-4 | The slide number is kept in the URL hash (`#7`), so a reload stays on the same slide. |
| R-5 | On screens 768 px wide and up, no slide is cut off: a slide taller than the space is shrunk to fit. Phones scroll. |
| R-6 | The live slide shows a QR code for `/r/d92-at` and live scan and feedback counts that refresh every 3 s. |
| R-7 | `GET /api/showcase` is public and returns only counts and the last 6 demo events (kind, time, product label, market, device or rating). It never returns names, contact details, IP addresses or free text. |
| R-8 | The counts include only live, non-bot rows for the fairafric demo codes and SKUs: no synthetic history, no pilot companies. |
| R-9 | A scan of the demo code shows in `/api/showcase` within 10 seconds (same bar as the demo's acceptance criterion). |
| R-10 | `/api/showcase` answers `Cache-Control: no-store`, is rate limited (120 per minute per client) and answers 503 when the database is down. |

## 3. Tests

| Test | Covers | File |
|------|--------|------|
| SC-1 | R-1, R-2 | `tests/e2e/showcase.spec.ts` |
| SC-2 | R-7, R-10 (shape, no-store, no personal fields) | `tests/e2e/showcase.spec.ts` |
| SC-3 | R-8, R-9 (a tagged test scan raises the count within 10 s) | `tests/e2e/showcase.spec.ts` |
| SC-4 | R-3, R-4 | `tests/browser/showcase.spec.ts` |
| SC-5 | R-5 (every slide at 1024×640, 1280×560, 1440×900) | `tests/browser/showcase.spec.ts` |
| SC-6 | R-6 | `tests/browser/showcase.spec.ts` |

Manual check before presenting: see "Test it by hand" in [docs/showcase/README.md](../showcase/README.md).
