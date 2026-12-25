# ADR 0019: One-screen product page after a scan

Date: 2026-12-23. Status: superseded by ADR 0020 (layout); its section switches stay. Replaces the card sequence of ADR 0015, addendum 2026-12-09. Keeps its intro.

## Context

After a scan, shoppers were taken through fixed cards: intro, story, rating, video, shop, closing card. The product agent (ADR 0018) was added inside the story card and the closing card. Feedback from the user (2026-12-20): the agent looked tacked on, and the sequence did not feel like a better flow. People who scan a pack usually have a question, or want one thing (the video, the shop). A forced order gets in the way.

## Decision

1. The short intro stays ("Thanks for choosing", logo, product name). It moves on by itself after about two seconds, and a tap skips it.
2. Then one screen, no steps, no Next or Skip:
   - Header: logo and brand.
   - Product: photo, name, variant and size, description.
   - **Ask** (only when the agent is on): question box first, with up to four of the company's approved FAQs as suggested questions. A suggested question shows its approved answer straight away, with no AI call and no cost. Typed questions go to the agent (ADR 0018) and show their sources.
   - FAQs: when the agent is off, all approved FAQs as a list. When it is on, the FAQs that are not suggestions, under "More questions".
   - Tiles: **Watch the video** (plays on the page, ADR 0015 video rules unchanged) and **Visit the shop** (counted through /o/<sku>).
   - More photos and links (ADR 0016).
   - **Rate**: stars at the bottom; a comment box appears after a star, as before.
3. The company's step switches keep their meaning, as switches for sections: story = description and extra photos and links; rate, video, shop = those sections. The admin text says "sections" instead of "steps one by one". No data change.
4. Without JavaScript, the plain product page shows, as before.
5. Unchanged: no cookies, no account, the anonymity line, what is counted (page view, video play, shop click, rating).

## Consequences

- One screen is simpler to test and to explain in the demo video.
- "Helpful?" buttons on answers are left out until answer review (slice 4b) stores them; a button that stores nothing would mislead.
- The closing card and "Start again" are gone.
