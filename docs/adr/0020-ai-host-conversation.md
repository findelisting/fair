# ADR 0020: AI host conversation after a scan

Date: 2026-12-25. Status: accepted. Replaces the layout of ADR 0019 (one screen); keeps its section switches and the intro of ADR 0015.

## Context

The one-screen page (ADR 0019) and the mockup that followed still read as a static click-through. The user wanted every question, including the suggested ones, answered by the AI. They also wanted the life of the old guided flow back: the ring, the rising words, the cards sliding in, the stars popping. The review in docs/platform/01-scan-experience-review.md lists what shoppers and companies need. The user chose the "AI host conversation" shape and asked to review it on the preview build with the real AI.

## Decision

1. The intro stays: logo ring, "Thanks for choosing", the product name rising. It moves on after about two seconds, or on a tap.
2. Then a conversation hosted by the company: its logo is the avatar.
   - The product card slides in: the photo zooms in, and the variant and size chips pop in.
   - Typing dots show, then a greeting, then suggestion chips that stagger in.
3. The chips are built from the content (lib/scanThread.ts). A chip shows only when its content exists.
   - Up to three approved FAQ questions.
   - Watch our story (video).
   - Tell me more (description, extra photos and links).
   - Rate it.
   - Where to buy (shop link).
   - The section switches in the admin turn the last four on and off.
4. Questions, typed or tapped, go to the product agent (/api/ask, ADR 0018).
   - The answer appears word by word, capped at about 1.4 seconds, then its sources fade in.
   - The honest fallback is unchanged.
   - With the agent off, there is no question box, and an FAQ chip shows its approved answer, labelled "From the FAQs of <company>".
5. Story, video, rating and shop open as cards inside the conversation, with the existing rules:
   - the video loads only after a tap and is counted through /v/<sku>;
   - the shop is counted through /o/<sku>;
   - the rating uses the same form and stores the same data.
6. After a rating, the host thanks the shopper, and Where to buy moves to the front.
7. The thread lives in memory only; nothing new is stored.
8. Unchanged: no cookies, no account, the no-JavaScript fallback page.
9. With reduced motion, nothing animates. The typing dots and the word reveal are skipped, and everything shows at once.

## Consequences

- Each tapped FAQ is an AI call, counted against the company's monthly cap (default 300). This is accepted for the demo; a cache of answers per question could come later.
- components/pilot/AskAgent.tsx is gone. Its logic is in components/pilot/HostThread.tsx. Shared pieces (logo, photo, video card, rating card) are in components/pilot/flowParts.tsx.
- Later slices plug in here: structured facts as cards, "Send this question to the company" (4a), and documents and URLs as sources (6a).
