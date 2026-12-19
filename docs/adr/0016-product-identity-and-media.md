# ADR 0016: Product identity fields, draft or published, extra photos and links

Status: Accepted, 2026-12-19 (platform slice 2b, see `docs/platform/00-audit-and-plan.md`).

## Context

The platform spec (§3, §4.1) asks for a product record with brand, GTIN, category, variant, a publication status and timestamps. The public product experience should support several images and external links. Pilot products (`skus`) have only a name, size, short text, one photo and one website link. They are always live once saved.

Decisions already made (plan §9a): no accounts. Finde staff edit everything in `/admin`. Printed QR destinations must never change.

## Decisions

1. **Columns on `skus`, not a new product table.** New columns: `brand`, `gtin`, `category`, `variant`, `publish_status` (`draft` or `published`, default `published`), `created_at` and `updated_at` (kept by a trigger). The text id (`<company>-<product>`) stays the persistent product identifier and the QR destination. Existing rows become `published`, so nothing live changes.
2. **"Archived" is the existing `status = 'inactive'`.** A product removed from the form is already switched off, never deleted, and its scans stay. No third state is added.
3. **Draft means not public.** A draft product's page and click routes answer 404. Its QR code is saved as `inactive`, so a scan shows the existing "code no longer active" page and records nothing. Publishing switches the code back on. Pausing and resuming a company only reactivates the codes of published products.
4. **GTIN is optional, validated in app code with the GS1 check digit** (8, 12, 13 or 14 digits). The DB checks the format only. A GTIN is unique per company. It is not shown on the public page.
5. **`product_media` table** for extra photos (`kind = 'image'`, at most 4 per product) and extra links (`kind = 'link'`, at most 4, each with a label of at most 40 characters). `upsert_company()` replaces a product's media on every save. `company_id` is set by the existing `set_event_company` trigger. It cascades when its product row is deleted. Videos stay links on the company (ADR 0015). Nothing is hosted.
6. **Extra links are counted** through `/o/<sku>?to=<n>`. The click goes to `clicks` with `target = 'link'`, and the redirect only ever goes to the stored URL. The dashboard counts link clicks with website clicks until analytics slice 6a separates them.
7. **Photos upload one per request.** Vercel refuses request bodies above 4.5 MB, and up to 12 products with 5 photos each would pass that in one save. The form uploads each picked photo through its own admin action, then saves the text with the returned URLs. The existing rule stays: a saved photo URL must be in the company's own storage folder. A new company's photos are only accepted while its subdomain is still free. Unused photos are removed after every save, as before, and that now includes extra photos.
8. **Brand defaults to the company name** on the public page when left empty.

## Consequences

- No printed code changes. Existing products, scans and dashboard links keep working.
- A photo uploaded for a save that then fails stays in the folder until the next successful save of that company cleans it up.
- No preview of a draft product yet. Preview comes with the onboarding work.
