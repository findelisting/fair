# Scan experience review and proposed flow

Date: 2026-12-23. Status: proposal, waiting for the user's decisions (section 6). Mockup: the canvas "Finde scan experience: proposed flow" (claude.ai artifact, private to the owner).

## 1. Why

The one-screen page (ADR 0019) removed the forced steps, but on the preview it still reads as a static list: photo, text, a question box, tiles, stars. It shows what the company typed, in the order the form asks for it, not what a shopper wants to know at that moment.

## 2. What a code can carry today

| Level | Fields |
|---|---|
| Company | name, logo, brand colour, website, one video link, which sections show (story, rate, video, shop), agent on or off |
| Product | name, brand, variant, size or format, category, GTIN, description, main photo, extra photos, extra links, shop link, draft or published |
| Knowledge | records of type FAQ, specification, ingredients, usage, safety, document, other; each approved, public or internal, AI allowed or not, linked to products, versioned, with a source name |
| Shopper input | 1 to 5 stars, optional comment (personal data removed), questions to the agent (not stored yet) |
| Code | product, feedback, shop, collection or brand target; campaign and market are recorded, never shown |

Missing for a good page: structured facts (ingredients list, allergens, nutrition, storage, disposal), origin and making steps, how to use or recipes, related products, a rating summary, an "updated on" date, and a way to pass on unanswered questions.

## 3. What matters

Shoppers scan in three moments, and each wants something different within seconds.

| Moment | What they want first |
|---|---|
| In the shop, before buying | What is it, is it for me (allergens, diet, size), is it any good (rating, origin), what does it cost or where else to buy |
| At home, using it | How to use, store or prepare it; answers to their own question |
| After using it | Say what they think, buy it again, see the rest of the range, dispose of the pack |

Companies want:

1. Their story and what makes the product different, told well.
2. Fewer repeated customer questions, answered correctly, with nothing said that they have not approved.
3. To learn what people ask and think, per product, market and campaign.
4. Measurable traffic to their shop and repeat purchases.
5. Little setup work: reuse the pack label, website and documents they already have.

## 4. Principles for the new flow

1. **Answer first, story second.** The top of the screen answers "what is it, is it for me, is it good" in five seconds.
2. **Built from the content.** A section appears only when the company has that information; the screen never shows an empty box.
3. **Ask is always there.** A bar fixed at the bottom of the screen, not a block in the middle of the page.
4. **Facts are structured, not prose.** Ingredients, allergens and nutrition as lists and badges, each with its source and date.
5. **Every claim has a source.** "From the pack label, checked 20 Dec 2026" under facts and answers.
6. **One main action, depending on content:** buy again when there is a shop link, otherwise rate.
7. **Unanswered questions go somewhere.** The shopper can pass the question on anonymously; the company answers it once and it becomes an FAQ (slice 4a).
8. Unchanged: anonymous, no cookies, nothing hosted, every click counted through Finde's own links.

## 5. Proposed flow

1. **Welcome** (1.5 s, tap to skip): logo, "Thanks for choosing", product name.
2. **Product home**
   - Full-width photo, brand chip, share button.
   - Name, variant and size; rating summary ("4.6 · 38 ratings from scans") once there are enough ratings.
   - Key facts as chips, from structured facts.
   - "Questions people ask": the top approved FAQs, later ordered by how often they are asked.
   - Explore tiles, each only when its content exists: Our story (video), Ingredients and allergens, Where it comes from, How to use, Store and recycle.
   - Main button: Buy again (shop link), then "Tried it? Rate it".
   - More from the company (collection or other products).
   - Footer: "Information approved by <company> · updated <date>", anonymity line.
   - Fixed bottom bar: "Ask about this <product>…".
3. **Ask**: chat with each answer's source and date; suggested questions; for questions without an answer, "Send this question to <company>" (anonymous).
4. **Detail screens**: Ingredients and allergens (ingredients, allergen badges with "may contain", nutrition, source and date), Story and origin (video, making steps, photos, source).
5. **Rate**: stars, optional quick tags (taste, texture, packaging, price, gift), optional comment, then thanks with Buy again and More from the company.

## 6. What this needs (to decide)

| # | Change | Effort |
|---|---|---|
| a | Structured product facts in admin: ingredients, allergens (contains or may contain), nutrition, storage, disposal, origin steps | New table and admin form; can be filled from a pack label photo or document later |
| b | Rating summary on the page (average and count, shown from a minimum number of ratings, for example 5) | Small; data exists |
| c | Quick tags on ratings | Small; new column |
| d | "Send this question" (knowledge-gap inbox, slice 4a) | As planned |
| e | Related products (same company or collection) | Small; data exists |
| f | "Updated on" date and source line per section | Small; versions exist |
| g | Documents and URLs as knowledge sources (slice 6a) to fill a to f with less typing | As planned |

Suggested order: b, e, f and the new layout first (no new data needed), then a, then d, then g.
