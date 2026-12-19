# Spec: platform slice 3a, public product agent

Design: ADR 0018.

## Behaviour

- **P3A-1:** with the agent on and an approved, public, AI-approved FAQ on the product, a question covered by that FAQ gets an answer. Its sources list exactly the cited records (title, type, version). This is Scenario A.
- **P3A-2:** a question that no approved record covers gets the fallback text, with no sources. The model is not called. This is Scenario B, without escalation until slice 4a.
- **P3A-3:** internal, draft, pending, archived and not-AI-approved records are never retrieved, even when they match the question word for word.
- **P3A-4:** another company's record never reaches the prompt, even if the question copies it word for word. This is Scenario E.
- **P3A-5:** after a record is archived, it is no longer used, and the next answer does not cite it. This is Scenario F.
- **P3A-6:** a sensitive question (for example "Does it contain peanuts?") is answered only from a `safety`, `ingredients` or `faq` record with coverage of at least 0.6. Otherwise it gets the fallback.
- **P3A-7:** any of these gives the fallback and never a fabricated answer (Scenario I):
  - provider error or timeout;
  - missing key;
  - invalid JSON;
  - empty or unknown citations;
  - reached monthly cap.
- **P3A-8:** the agent switched off, a draft product, an unknown SKU, another company's SKU, or the fairafric demo host all answer 404.
- **P3A-9:** the request needs no account and sets no cookie. The question is 1 to 300 characters. Above 10 requests a minute from one address, the reply is 429. This is Scenario G.
- **P3A-10:** the product page shows "Ask about this product" only when the agent is on. The page works without it.

## Tests

- Unit (`tests/unit/productAgent.spec.ts`): sensitive detection, evidence gate thresholds, output parsing, grounding check, fallback texts.
- e2e (`tests/e2e/productAgent.spec.ts`, with `AGENT_PROVIDER=fake`): P3A-1 to P3A-9 against a throwaway pilot company.
- Browser (`tests/browser/productAgent.spec.ts`): ask a question on the product page, see the answer and its sources.
