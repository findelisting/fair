# Slice 14: Agent permissions and guided chat

Decision record: [ADR 0014](../adr/0014-agent-permissions-and-guided-chat.md). Builds on the state cookie of [ADR 0013](../adr/0013-data-origin-and-onboarding.md).

## 1. Behaviour

1. Before the client saves agent access, the Agent section shows only the permission card. It has three checkboxes:
   - "Your QR data" (checked by default),
   - "Connected sources" (disabled with "Connect your website first" while the website is not connected),
   - "Public web references" ("Pre-researched public listings with source and date. No live browsing.").
2. "Save access" posts `action=agent-access` and the checked `scope` values to `/api/demo-state`. The page comes back at `#agent` with the grants applied.
3. After that, the section shows the granted scopes as chips, a "Change access" link (`?agent=settings#agent`), the question chips, and the guided chat.
4. A fixed question or chat question outside the granted scopes shows "Needs <scope> access" and a "Change access" link. It shows no numbers.
5. The chat answers one question at a time:
   - metrics: scans, feedback answers, average rating, themes, page views, website sessions, video plays, shop clicks, prices of comparable bars, and "what can you do";
   - breakdowns: bar, market, campaign, device, page;
   - filters: bar, market and campaign by name;
   - periods: today, last 7 days, last 30 days, all time.
6. Every chat answer has one sentence, a "Covers:" line, the scopes used, and sources with live/synthetic counts and a date.
7. A question the matcher cannot read gets "I can't answer that from your data yet." and three suggested questions. Clicking a suggestion asks it.
8. "Restart demo" clears the grants.

## 2. Interfaces

- Cookie bits: 1 welcome, 2 website, 4 access saved, 8 QR data, 16 connected sources, 32 public web.
- `POST /api/demo-state`, `action=agent-access`, repeated `scope` field. Unknown scope values are ignored.
- `POST /api/agent/chat`, JSON `{ text }`:
  - 200 `{kind:'answer', text, covers, scopes, sources, counts}` or `{kind:'unknown', text, suggestions}`;
  - 403 `{kind:'blocked', needs, reason}`;
  - 400 for bad input;
  - 415 for a body that is not JSON;
  - 429 when rate limited;
  - 503 for a database error.
  - Always `Cache-Control: no-store`. No cookie is set.
- `GET /api/agent?q=` answers 403 `{kind:'blocked', needs}` when the scope is missing.
- `agent_chat_counts(p_metric, p_group, p_sku, p_market, p_campaign, p_days)` returns `key, label, total, live, synthetic, amount, first_ts, last_ts`. It is executable by service_role only.

## 3. Tests

### Unit (`tests/unit/agentAccess.spec.ts`, `tests/unit/agentChat.spec.ts`)

- **A-1** `agent-access` sets bit 4 and exactly the chosen scopes. Unknown scopes are ignored. `restart` clears all.
- **A-2** The connected scope counts only while the website is connected.
- **A-3** Fixed questions need QR data, and the price question needs public web. `missingScopes` lists what is missing.
- **C-1** "How many scans in Austria last week?" reads as scans, market AT, 7 days.
- **C-2** Whole words only:
  - "what happened at the trade fair" reads as campaign trade-fair-2027, with no market;
  - "dark" alone reads as no bar;
  - "92%" reads as dark-92.
- **C-3** "Which market has the most feedback for the oat bar?" reads as feedback, by market, sku creamy-oat.
- **C-4** Unknown text reads as unknown and returns three suggestions. Empty text and text over 200 characters are refused.
- **C-5** Scope per metric: website metrics need connected sources, prices need public web, everything else needs QR data.
- **C-6** Answer sentences:
  - the top group with the runner-up;
  - ties;
  - no rows gives `NO_DATA`;
  - an average rating to one decimal;
  - the "Covers:" text names the filters and the period.
- **C-7** No chat output contains a banned claim word.

### API (`tests/e2e/agentChat.spec.ts`)

- **E-CH-1** Without a session, the chat API returns 401.
- **E-CH-2** With no grant, a scans question gives 403 with `needs: ['qr']`, and `/api/agent?q=top-theme-dark-92` gives 403.
- **E-CH-3** With QR data only:
  - "scans in Austria" gives 200, with a source that has rows;
  - "what do comparable bars cost" gives 403 with `needs: ['web']`;
  - "website sessions by market" gives 403 with `needs: ['connected']`.
- **E-CH-4** With connected granted but the website disconnected, a sessions question gives 403 with `needs: ['connected']` and reason `website-not-connected`.
- **E-CH-5** An unknown question gives 200 `kind:'unknown'` with 3 suggestions.
- **E-CH-6** Bad input is refused:
  - form body gives 415;
  - empty text gives 400;
  - 201 characters gives 400.
  - Every reply has `no-store` and no `set-cookie`.
- **E-CH-7** With all scopes and a connected website, "shop clicks by bar" gives 200 with a synthetic source.

### Browser (`tests/browser/agentChat.spec.ts`)

- **B-CH-1** First use:
  - the card shows, and no question chips;
  - QR data is checked;
  - connected sources is disabled with the hint;
  - after saving, scope chips and the chat show.
- **B-CH-2** A chat question streams an answer with "Covers:" and sources. A blocked question shows "Needs" and "Change access". "Change access" reopens the card with the current values.
- **B-CH-3** An unknown question shows suggestions. Clicking one asks it.
