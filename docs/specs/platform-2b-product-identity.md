# Spec: platform slice 2b, product identity and media

Design: ADR 0016.

## Admin form, per product

| Field | Rule |
|---|---|
| Brand (optional) | At most 80 characters. Empty means the company name |
| Variant (optional) | At most 40 characters, e.g. "70% dark" |
| Category (optional) | At most 40 characters, e.g. "Chocolate bar" |
| GTIN / barcode (optional) | Digits only (spaces allowed while typing). 8, 12, 13 or 14 digits with a valid GS1 check digit. Unique within the company |
| Published | Checkbox, on by default. Off = draft |
| Extra photos | Up to 4, JPEG, PNG or WebP, 2 MB each after shrinking |
| Extra links | Up to 4, each a label (1-40 characters) and an https address |

## Behaviour

- **P2B-1:** saving stores all fields. Opening the edit form shows them again.
- **P2B-2:** a draft product's page `/p/<sku>`, feedback page and `/o/<sku>` answer 404. Its code is inactive: scanning it shows the "code no longer active" page and stores no scan.
- **P2B-3:** publishing the product makes its page and code work again. The code URL is unchanged.
- **P2B-4:** pausing and then resuming a company leaves draft products' codes inactive.
- **P2B-5:** a published product's page shows the variant, the brand (or company name), the extra photos and the extra links.
- **P2B-6:** `/o/<sku>?to=<n>` records one click with `target = 'link'` and redirects to link n of that product. An unknown n answers 404.
- **P2B-7:** an invalid GTIN, a duplicate GTIN within the company, a fifth photo or link, a link without a label or a non-https link is refused next to its field. Nothing is saved.
- **P2B-8:** existing products (before this slice) are published, and their pages and codes behave as before.

## Tests

- Unit (`tests/unit/companyConfig.spec.ts`): CO-13 GTIN check digit, CO-14 new field limits and defaults, CO-15 photos and links limits, CO-16 payload: draft code inactive, media rows in order.
- e2e (`tests/e2e/pilot.spec.ts`): E-PI-8 draft product 404 and inactive code without a stored scan, E-PI-9 published page shows media, E-PI-10 link click recorded and redirected.
- Browser (`tests/browser/admin.spec.ts`): B-AD-10 new fields, an extra photo and a link are saved and shown again.
