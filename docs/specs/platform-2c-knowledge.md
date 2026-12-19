# Slice 2c — Product knowledge and FAQs

[ADR 0017](../adr/0017-product-knowledge-and-faqs.md) defines the data model. Apply `20261219160000_knowledge.sql` before the product agent migration.

## Staff workflow

Open **Knowledge & FAQs** from a pilot company in admin. At `/admin/<slug>/knowledge`, choose one or more active products, a type, a question or title, content and a source. Category and change note are optional. New entries default to internal visibility.

| Decision | Current status | Shopper effect |
| --- | --- | --- |
| Save draft | draft | Withdraw any prior FAQ |
| Submit for review | pending | Withdraw any prior FAQ |
| Approve | approved | Display only if public, type FAQ and marked for display |
| Archive | archived | Withdraw and keep the history |

AI permission is independent of FAQ display. It can be granted only on approval of public content. An internal record cannot be marked for public display. Each save starts from the version the editor loaded. If another save wins, the editor must copy their changes and reload.

## Product page

Resolve a published active product on its own pilot host. Filter by company and SKU before returning questions, answers and categories. Sort by category and question. Show expandable answers in the story step, or at the end if the story step is disabled. The plain page also supports FAQs without JavaScript. Omit the section when empty. Keep internal content, source references, change notes and old versions out of shopper responses.

## Acceptance checks after migration

- `npm run check:companies` verifies mixed-company links and stale writes fail with the expected errors, and an unchanged citation reuses its source. The transaction rolls back.
- `tests/e2e/knowledge.spec.ts` verifies the product response excludes private and unapproved content, reflects edits and removes archived answers. It checks all three saved snapshots.
- `tests/browser/knowledge.spec.ts` signs in as staff, saves a draft, approves, edits and archives it, then reads the original answer from history.
- Both Playwright tests create and delete their own pilot. Use the project's test window outside a live demo because the shared suite cleans up page views.
