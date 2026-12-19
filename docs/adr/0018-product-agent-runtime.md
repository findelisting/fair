# ADR 0018: Public product agent (runtime, retrieval, evidence gate, grounding)

Status: Accepted, 2026-12-19 (platform slice 3a; plan `docs/platform/00-audit-and-plan.md` §6, decisions §9a).

## Context

Shoppers should be able to ask a question about the product they scanned. They need no account and no personal data. Answers must come only from approved product knowledge, which is slice 2c, ADR 0017. The agent must never invent product facts, and it must still work when the AI provider is down. Decision §9a: Groq for now, behind one wrapper, so a customer can bring another provider later.

The existing fairafric "product agent" (ADR 0006, 0014) is an internal analytics helper without an LLM. It stays as it is. This is a new, separate module.

## Decisions

1. **One endpoint, `POST /api/ask`, on company hosts only.** The company comes from the host, set by the proxy, never from the body. The body carries only `{ sku, question }`. The product must be active, published, of that company, and the company must have the agent switched on. Anything else answers 404. On the fairafric demo host the route does not exist.
2. **Retrieval in Postgres, no embeddings yet.** An English full-text `search` column on `knowledge_records`, plus one function `agent_retrieve(company, sku, question)`. It returns only records that are `approved`, `public`, `approved_for_ai`, of that company and linked to that product. Internal, draft, pending and archived records can never reach the prompt, because the SQL never returns them. Each result carries a **coverage** score: the share of the question's content words found in the record. A product holds tens of records, so this is enough. Embeddings can come later without changing the API.
3. **Evidence gate in code, before any model call.** No record, or best coverage below 0.5, means no model call: the reply is "no verified information". A question about allergens, health, pregnancy, children, safety, certification or regulation is **sensitive**. It needs coverage of at least 0.6 from a record of kind `safety`, `ingredients` or `faq`. The model's own confidence is never used to decide this.
4. **Generation with a strict contract.** The system prompt holds only rules. Records and the question go in as delimited data. The model has no tools. The output must be JSON `{status, answer, cited, category}`.
5. **Grounding check in code.** The answer is rejected, and becomes "no verified information", when:
   - the JSON is invalid;
   - `status` is not `answered` or `partial`;
   - `cited` is empty;
   - `cited` names a record that was not retrieved.
   Sources shown to the shopper are the cited records only: title, type and version.
6. **Honest fallback until slice 4a.** Questions are not stored yet, and there is no knowledge-gap inbox. So the agent never claims that a question was passed on. It says: "I don't have verified information about this yet. Please check the FAQs below or contact the company." Slice 4a adds logging and escalation.
7. **Failure handling.** A provider timeout (10 s), an error, a missing API key or a reached monthly cap gives the same honest fallback, never a guess. The page and FAQs keep working without JavaScript and without the agent.
8. **Cost control.** Each company has `agent_enabled` (default **off**) and `ai_monthly_cap` (default 300 model calls). `ai_usage` counts calls and tokens per company per month. It is reserved atomically before the call, so parallel requests cannot pass the cap. There is also an in-memory limit of 10 questions per minute per address. The address is never stored.
9. **Provider wrapper.** `lib/productAgent/provider.ts` calls Groq's OpenAI-compatible API with `fetch`, so no new dependency is added. The model is `openai/gpt-oss-20b`, set by `AGENT_MODEL`. Outside production, `AGENT_PROVIDER=fake` selects a deterministic fake for tests. In production the fake is refused.
10. **Switch.** Finde staff switch the agent on or off per company on the admin company page. The page also shows this month's usage.

## Consequences

- No question text is stored in this slice. Analytics and the inbox come in 4a.
- English stemming only. Questions in other languages mostly retrieve nothing, so the agent says it has no verified information rather than guessing.
- A real `GROQ_API_KEY` must be set locally and in Vercel. Without it the agent always falls back.
