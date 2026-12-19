# ADR 0017 — Product knowledge and FAQs

Accepted 2026-12-19 for platform slice 2c.

## Context

A company may use the same answer on several products. Staff need to review it once, keep its source and decide separately whether shoppers can read it and the product agent can use it. The shared admin login remains in place under [the platform plan](../platform/00-audit-and-plan.md) section 9a.

## Decisions

1. Store FAQs and other knowledge together in `knowledge_records`. For FAQs, the title supplies the question. Link each record to one or more active products of the same pilot through `knowledge_record_products`. Draft products can be prepared before publication under [ADR 0016](0016-product-identity-and-media.md).
2. Every save replaces the current state. Only public, approved FAQs with `show_as_faq` appear on product pages. AI eligibility separately requires public visibility, approval and `approved_for_ai`. A draft, pending review or archive withdraws the previous version immediately. Archive retains the history.
3. The admin action verifies the session. The server calls the invoker function `save_knowledge` as the service role. All four tables force RLS. Only the service role receives application grants, with insert and select only on sources and versions. Product validation, revision checking, link replacement and a version snapshot share one transaction.
4. Keep source labels and URLs in `knowledge_sources`. An unchanged source keeps its ID. A changed citation creates a new row so existing versions remain traceable. URLs are references only. The application never fetches them.
5. Append the record, source and SKU selection to `knowledge_versions` at each successful save. The key is the record ID and version. Reject a stale editor rather than merging competing approval decisions. The shared login identifies the actor as Finde staff.

## Consequences

An edit affects all linked products. To keep the old answer live during review, staff need a separate draft record. Deleting a pilot removes its knowledge and history through cascading foreign keys. If the FAQ query fails, shoppers can still use the rest of the page.

See the [acceptance criteria](../specs/platform-2c-knowledge.md).
