# ADR 0014: Agent permissions and guided chat

- Status: Accepted (2026-11-28)
- Date: 2026-11-28
- Scope: the Product agent section of `/dashboard`, `/api/agent`, a new `/api/agent/chat`, and the demo-state cookie from ADR 0013. Slice 14 of the follow-up work.
- Spec: [docs/specs/slice-14-agent-chat.md](../specs/slice-14-agent-chat.md)

## Context

Feedback from the user (2026-11-28):

1. The agent should ask permission before it works on the data the client has collected.
2. The client chooses whether the agent may use the internet and/or only review internal data.
3. The client should be able to chat with their data in the agent section.

CLAUDE.md does not allow an external LLM in the prototype. Every answer must list its sources.

Choices made by the user (2026-11-28, question tool):

- **Chat engine: client chat thread + `POST /api/agent/chat`** (chosen), not a GET form with `?chat=` in the URL. Typed text never lands in a URL, browser history or server log; the thread keeps a few turns in the browser. The fixed question chips keep working without JavaScript.
- **Permission: one card before first use** (chosen), not a prompt for each question.

## Stress test

| # | Finding | Effect if ignored | Fix (see Decision) |
|---|---|---|---|
| 1 | **Permissions only hidden in the UI** | Anyone can call `/api/agent` directly and get answers the client did not allow | Both APIs read the signed state cookie on the server and refuse a question outside the granted scopes (decision 3) |
| 2 | **Typed text may hold personal data** ("ask Anna from Rewe…") | It ends up in logs or the database | The text is never stored and never logged; logs carry only the matched intent id and a reason. Max 200 characters. `Cache-Control: no-store` (decision 5) |
| 3 | **A keyword matcher misreads a question** ("at" read as Austria, "dark" as a bar) | Wrong numbers presented with confidence | Entities match whole words and full names only (not two-letter codes); every answer states its reading in a "Covers:" line, so a misreading is visible (decision 4) |
| 4 | **Unanswerable questions** | A made-up answer, or a dead end | A fixed reply "I can't answer that from your data yet", plus three questions it can answer. It never guesses (decision 4) |
| 5 | **"Chat" suggests an AI** | The client believes an LLM reads their data | The panel says "Guided chat: matches your question to known data questions. No external AI." (decision 6) |
| 6 | **"Internet access" suggests live browsing** | The client thinks the agent scrapes the web; CLAUDE.md forbids live scraping | The scope is named "Public web references" and the card says "Pre-researched public listings with source and date. No live browsing." (decision 1) |
| 7 | **Connected sources granted, then the website is disconnected** | Answers from a source that is not connected | The effective scope is the grant AND the connection; the agent then says "Connect your website first" (decision 2) |
| 8 | **Existing tests call the agent without permissions** | About 15 agent tests fail | `signInContext` "ready" also grants all three scopes; the agent API tests send a state cookie (decision 8) |
| 9 | **Cross-site requests** | Another site changes the grants or reads answers | The state cookie is SameSite Lax (not sent on cross-site POST); the chat API accepts only `application/json` (decision 5) |
| 10 | **Flooding the chat API** | Database load during the demo | The existing per-IP limiter (60 a minute) guards `/api/agent/chat` (decision 5) |
| 11 | **Live and synthetic rows mixed** | A synthetic number read as real | Every data answer gives live and synthetic counts in its source line, as the fixed answers do (decision 4) |
| 12 | **No access granted at all** | An empty, broken-looking panel | The panel says "The agent has no data access" with a "Change access" button (decision 2) |
| 13 | **Follow-ups ("and in Germany?")** | The matcher has no memory and answers the wrong thing | Not supported: a question without a metric gets the "can't answer yet" reply with suggestions. Stated in "Not done" |

## Decision

1. **Three scopes.** "Your QR data" (scans, feedback, Finde's own page views), "Connected sources" (website analytics, synthetic, once connected), "Public web references" (the pre-researched competitor listings in `data/competitors.json`; no live browsing).
2. **Permission card.** Until the client saves a choice, the Agent section shows only the card: three checkboxes (QR data checked by default; connected sources disabled with "Connect your website first" while not connected), and "Save access". Plain form POST to `/api/demo-state` (action `agent-access`, fields `scope=qr|connected|web`), so it works without JavaScript. Afterwards the section header shows the granted scopes as chips and a "Change access" link (`?agent=settings#agent`) that reopens the card with the current values. "Restart demo" clears the grants. With no scope granted, the panel says so and offers "Change access".
3. **Cookie bits and enforcement.** Bit 4 access saved, bit 8 QR data, bit 16 connected sources, bit 32 public web. Effective connected scope = bit 16 and bit 2 (website connected). `/api/agent` and `/api/agent/chat` read the cookie; a question outside the scopes gets `403 {needs: [...]}` from the API, and the panel shows "Needs <scope> access" with a "Change access" link. The fixed questions need QR data, except "What do comparable dark bars cost?", which needs public web.
4. **Guided chat.** A pure matcher in `lib/agentChat.ts` reads one question into an intent: metric (scans, feedback answers, average rating, themes, page views, website sessions/video plays/shop clicks, prices, help), an optional breakdown (bar, market, campaign, device, page), optional filters (bar, market, campaign by name) and an optional period (today, 7 days, 30 days, all). One database function `agent_chat_counts` counts it, read-only and service role only. The answer is one sentence built by code, a "Covers:" line, the scopes it used, and sources with row counts (live/synthetic) and dates. Anything the matcher cannot read gets the fixed reply and three suggestions.
5. **Chat API.** `POST /api/agent/chat`, behind the gate, JSON `{ "text": string }` (1 to 200 characters, `application/json` only). Answers: 200 answer, 200 `{kind: 'unknown'}`, 403 `{kind: 'blocked', needs}`, 400 bad input, 429 rate limited, 503 database error. Nothing typed is stored or logged.
6. **Chat UI.** A client component under the question chips: a thread of up to 10 turns in memory only (gone on reload), an input "Ask about your data…", Send, answers streamed with the existing `AnswerStream`, each with "Covers:", scope chips and sources. Label: "Guided chat: matches your question to known data questions. No external AI."
7. **Files.** New: `lib/agentAccess.ts`, `lib/agentChat.ts`, `lib/agentChatData.ts`, `app/api/agent/chat/route.ts`, `components/dashboard/AgentPermissions.tsx`, `components/dashboard/AgentChat.tsx`, one migration. Changed: `lib/demoState.ts`, `app/api/demo-state/route.ts`, `app/api/agent/route.ts`, `components/AgentPanel.tsx`, the Agent section of `app/dashboard/page.tsx`. No styling outside the agent section (a parallel UI session owns the rest).
8. **Tests.** `signInContext` "ready" adds `agent-access` with all three scopes. New tests start from no grant.

## Not done, and why

- **An external LLM**: CLAUDE.md forbids it for the prototype.
- **Follow-up questions with memory**: a keyword matcher cannot resolve "and in Germany?" honestly. Each question must stand on its own.
- **Live web browsing**: CLAUDE.md forbids live scraping.
- **Storing the chat**: no value for a 10-minute demo, and typed text may hold personal data.
