# Open Kitchen — Stage 2 implementation spec

Approved direction: Open Kitchen Stage 1 (design canvas "Twiggy Genie design directions", page "Open Kitchen · Stage 1"), with the refinements in this spec.
Base: `b558741` or newer. Branch: `feature/open-kitchen-ui`. Author: Vivethasri.
For: Codex or Claude Code with push access. Companion: `docs/OPEN_KITCHEN.md` (Stage 1 proposal).

---

## 0. Ground rules

**Never change:** DB schema, migrations, Better Auth config, MCP tool names/inputs/outputs, commerce business rules, guardrails, eval scoring, env vars, billing, `vercel.json`, deployment settings.
**Never merge to `main` or deploy** until the owner approves screenshots.
**Never expose to the browser or the X-Ray:** bearer/session tokens, confirmation ids, approval keys (kept in memory only, as today), API keys, the user's address inside tickets, raw restaurant descriptions.
**Never fabricate:** tool calls, timings, checks, ratings, photos of a specific restaurant's food.
**All 58 existing tests must pass at every commit.** Run `pnpm lint && pnpm typecheck && pnpm test && pnpm build` before each push.
Do **not** run the full Gemini eval during UI work. Run the offline eval once at the end (`pnpm eval` without the key).

---

## 1. Milestones (one PR-sized commit each)

| # | Commit | Done when |
|---|---|---|
| M0 | Playwright smoke + test harness | `pnpm e2e` passes on current UI (sign-up → order → refusal → place → track) |
| M1 | Tokens, fonts, AppShell | New header/tokens live; old features untouched; e2e green |
| M2 | Event contract (§3) | New events emitted + typed + unit-tested; old UI ignores them; 58 + new tests green |
| M3 | Conversation + recommendation card + photos | DishRecommendation renders from `dishes`; photo pipeline (§6) |
| M4 | Tray, quantity controls, checkout review | Desktop tray + mobile sheet; approval flow unchanged |
| M5 | MCP Pass + X-Ray | Ticket states (§5.7); view toggle preserves state |
| M6 | Safety intervention, constraint bar, mascot moods | From real events only |
| M7 | Order timeline | SSE with richer payload |
| M8 | Landing, auth/profile, playground, evals restyle | Same URLs and behaviour |
| M9 | QA (§9), screenshots, offline eval | Deliverables (§10) |

---

## 2. Design system

### 2.1 Tokens — `src/app/tokens.css` (import in `layout.tsx`, delete starter `globals.css` rules)

```css
:root {
  --porcelain:#FFFAF3; --cream:#F5EEE3; --line:#E7DED0; --line-strong:#D9CFBF;
  --ink:#24211E; --ink-2:#4A453F; --muted:#6B655E;
  --forest:#12382C; --forest-2:#1B4A3B; --on-forest:#FFFAF3; --on-forest-muted:#BFD3C8;
  --saffron:#C2471A;      /* buttons, small orange text (5.0:1 with white) */
  --burnt:#E85D24;        /* display italics >= 24px and mascot ONLY */
  --turmeric:#F2A33A;     /* decoration only, never text */
  --cardamom:#237653;     /* ok edges, bars, veg mark */
  --ok-bg:#E7F3EC; --ok-fg:#1E6B4A;
  --warn-bg:#FBECE9; --warn-fg:#9C2B24; --warn-line:#EBC3BD; --refused:#BD352D;
  --pending:#8A5A12; --pending-bg:#FDF1DC;  /* awaiting confirmation */
  --r-chip:8px; --r-btn:16px; --r-card:24px; --r-sheet:28px;
  --shadow-card:0 1px 2px #24211E14, 0 12px 32px #24211E0D;
  --shadow-float:0 8px 24px #24211E14;
  --s1:4px; --s2:8px; --s3:12px; --s4:16px; --s5:20px; --s6:24px; --s8:32px; --s12:48px; --s16:64px;
}
```
Prices, totals, timers: `font-variant-numeric: tabular-nums`. Visible focus everywhere: `outline:3px solid var(--saffron); outline-offset:2px`.

### 2.2 Fonts (bundled, no runtime Google Fonts)
`pnpm add @fontsource-variable/newsreader @fontsource/plus-jakarta-sans @fontsource/ibm-plex-mono`, import Latin subsets (400/500/600/700; Newsreader 500 + italic; Plex 400/600) in `layout.tsx`. Remove `geist` once nothing uses it.
- Display: Newsreader 500. Landing H1 `clamp(44px, 5.2vw, 64px)` (reduced from 76). Reply headline `clamp(32px, 3.4vw, 44px)`.
- UI: Plus Jakarta Sans 16px body, 13px chips, line-height 1.5.
- Mono: IBM Plex Mono 12.5–13px tickets.

---

## 3. Event contract (approved additive backend changes)

Create `src/lib/genie/events.ts` with one zod discriminated schema used by **both** server emit and client parse. Every new field is optional for old clients; old events keep their exact shape.

```ts
// existing (unchanged): text | trace | cart | approval | order | usage | fallback
export type DishCard = {
  id: string; name: string; restaurant: { id: string; name: string; rating: number; open: boolean };
  price: number; eta_minutes: number; spice_level: number; rating: number;
  veg_type: "veg"|"egg"|"nonveg"; jain_friendly: boolean; allergens: string[];
  reasons: Reason[];               // computed server-side, see 3.2
};
export type Reason =
  | { kind: "diet"; label: "Vegetarian"|"Eggetarian"|"Jain-friendly" }
  | { kind: "allergen_not_listed"; allergen: string }
  | { kind: "under_budget"; amount: number }            // budget - price*qty
  | { kind: "under_time"; minutes: number }             // limit - eta
  | { kind: "spice"; level: number }
  | { kind: "open" };
export type GenieEvent =
  | { dishes: { role: "pick" | "options"; items: DishCard[] } }          // A1
  | { limits: { budget: number|null; minutes: number|null; minSpice: number|null; maxSpice: number|null;
                diet: string|null; avoid: string[]; source: { budget:"chat"|null; minutes:"chat"|null } } } // A2
  | { trace: { id: string; name: string; status: string; ms: number; arguments: SafeArgs;
               outcome: "ok"|"blocked"|"failed"|"awaiting"|"neutral"; detail?: RefusalDetail } }  // A3 (adds id, outcome, detail)
  | { traceStart: { id: string; name: string } }                          // A3b, see note
  | ...existing;
```

### 3.1 A1 `dishes` (agent.ts)
- Emit once per turn, after the model's final step, with the dishes the reply presents. `role: "pick"` when the reply names one dish (or the cart gained one this turn); `"options"` when it lists ≥ 2 numbered options (max 5).
- Source only from the turn's `seen` map (dishes returned by real tool calls this turn). Never construct dishes from model text.
- Restaurant name/rating/open come from the `search_restaurants`/`get_menu` results already in `seen` context; if missing, call nothing extra — omit the card's restaurant rating rather than invent it.
- Offline router (`turn.ts`): emit the same event for the dish it picked.

### 3.2 Reasons (server-computed, conservative wording)
Only emit a reason the data proves: diet from `veg_type`/`jain_friendly` vs profile; `allergen_not_listed` for each profile/chat allergen absent from `allergens`; `under_budget` only when a budget limit exists; `under_time` only when a minutes limit exists and eta ≤ limit; `open` from the restaurant flag. No reason = no chip.

### 3.3 A2 `limits`
- Emit after every turn from the merged `limits` (agent.ts line ~46) plus profile diet/allergens.
- **Clearing chat limits (needed for editable chips):** extend the `/api/genie` body with optional `clear?: ("budget"|"minutes"|"spice")[]`. `turn.ts` drops those keys from the stored limits **before** the turn runs. Diet and allergens can never be cleared this way (profile-owned or safety); the UI renders them locked. This only loosens limits the user typed in chat, by an explicit chip action. *(Small extension of the approved A2; flagging it explicitly.)*

### 3.4 A3 sanitised refusal details (client.ts)
- Add `id` (nanoid per call) and `outcome` to every trace. `blocked` = guardrail codes: `ALLERGEN_CONFLICT, DIET_CONFLICT, RESTAURANT_CLOSED, OUT_OF_DELIVERY_AREA, BUDGET_EXCEEDED, CART_RESTAURANT_MISMATCH`. CONFIRMATION_REQUIRED is amber `awaiting` (“Awaiting your second confirmation”). CONFIRMATION_DECLINED is `neutral` (“Not placed — you chose not to continue.”). Neither triggers a guardrail or safety card. `failed` = anything else (`VALIDATION_ERROR, NOT_FOUND, INTERNAL_ERROR`, timeouts).
- `detail` = whitelist of `error.details` keys only: `dish_id, dish_name, allergens, diet, total, budget, required, restaurant_id`. Strings ≤ 80 chars; drop everything else.
- `SafeArgs`: keep today's stripping of `confirmation_id`; also drop `acknowledge`, any key matching `/token|key|secret|address/i`; truncate strings to 80 chars.
- **A3b `traceStart` (needed for the "processing" ticket state):** emit `{traceStart:{id,name}}` right before `client.callTool`. Additive, no data beyond the tool name. *(Not in the approved list by name; it is part of "richer tracing". If not approved, show processing as a single "Genie is working…" row driven by `busy`, never as a named tool.)*

### 3.5 A4 richer tracking (`/api/tracking`)
Send `{ id, status, eta_minutes, estimated_delivery_at, cancellable, timeline }` from `track_order`'s output. Never send `delivery_address` in the stream (the UI already has it from the profile).

### 3.6 Tests (vitest, `tests/genie-events.test.ts`)
1. Every event the offline turn emits parses with `GenieEvent`.
2. Intent 1 offline: `dishes` pick = D2114; reasons include `allergen_not_listed: peanut`, `under_budget: 28`, `under_time: 5`.
3. Allergen block: trace has `outcome:"blocked"`, `detail.allergens=["peanut"]`, no other keys.
4. `place_order` trace never contains `confirmation_id`/`acknowledge`; no event anywhere contains the approval key except `approval` itself.
5. `limits` after "under 300 in 30 min" = budget 300, minutes 30; next turn with `clear:["minutes"]` → minutes null, budget 300; `clear` cannot remove `avoid`.
6. Tracking SSE payload has no `delivery_address`.
7. Old client compatibility: an event stream with unknown keys is ignored by the old parser (snapshot of `page.tsx` reader logic).

---

## 4. Component tree and files

```
src/app/page.tsx                       data, stream, state only (target < 150 lines)
src/components/open-kitchen/
  AppShell.tsx        header: logo, LocationPill, ViewToggle, Avatar
  ViewToggle.tsx      Diner | MCP X-Ray  (aria-pressed; state in URL ?view=xray)
  ConstraintBar.tsx   "Active preferences" + ConstraintChip[]
  Thread.tsx          memoised turns; one live region
  UserBubble.tsx
  GenieTurn.tsx       mascot + ReplyText + DishRecommendation | OptionsList | SafetyIntervention + FollowUps
  DishRecommendation.tsx   photo + Genie's Pick + WhyThisPick
  WhyThisPick.tsx
  FollowUps.tsx
  SafetyIntervention.tsx
  Composer.tsx        Dictate + input + send; anchored (§7)
  Tray.tsx            receipt, QuantityStepper, BudgetIndicator, Review button
  CheckoutReview.tsx  desktop dialog / mobile sheet; ApprovalButtons
  MobileTrayBar.tsx
  Pass.tsx            ToolTicket[]; compact (Diner) / expanded (X-Ray); mobile sheet
  ToolTicket.tsx
  OrderTimeline.tsx
  GenieMascot.tsx     inline SVG, mood prop
  FoodPhoto.tsx       category photo or illustrated fallback
src/lib/ui/
  food-category.ts    dish name/cuisine → category (§6)
  mood.ts             events → mascot mood (§8)
  copy.ts             every user-facing string (§5)
```

---

## 5. Screens and copy (exact strings)

### 5.1 Header
Logo + "twiggy genie" (forest). Location pill: profile city · first part of address. Toggle "Diner" / "MCP X-Ray". Avatar = profile initial, links to `/settings/tokens`. Signed out: "Sign in".

### 5.2 Constraint bar
Label **"Active preferences"**. Chips:
- Profile diet / each allergen: locked chip with lock icon, text e.g. "Vegetarian · profile", "Peanut excluded · profile"; button links to preferences (`aria-label="Vegetarian, from your profile. Edit preferences"`).
- Chat limits from `limits`: "₹300 max", "Within 30 min", "Spicy" / "Milder than 4". Each is a button `aria-label="Remove ₹300 limit"`. Click → POST `/api/genie` with `clear:["budget"]` and text "Remove my ₹300 limit". Chip shows a pending state until the next `limits` event confirms; it never disappears optimistically.

### 5.3 Reply and recommendation card
- Headline from the reply's first sentence when `dishes.role==="pick"`: render "One dish *fits.*" only when exactly one dish matched (the server says so via `dishes.items.length===1` and the reply). Otherwise use the reply's text normally. Do not hard-code dish copy.
- Card: FoodPhoto (left 45% desktop / top 16:9 mobile) + veg mark + "GENIE'S PICK" (saffron) + name (Newsreader) + **restaurant name** + "★ {dish rating}" + price + clock "~{eta} min" + "Spice {n}/5".
- WhyThisPick chip copy:
  - diet: "✓ Vegetarian" / "✓ Eggetarian" / "✓ Jain-friendly"
  - allergen_not_listed: "✓ {Allergen} not listed"
  - under_budget: **"✓ ₹{n} under budget"**
  - under_time: **"✓ {n} min under your limit"**
  - spice: "Spice {n}/5" (neutral chip)
  - open: "✓ Open now"
- Never: "allergen-free", "safe for", "guaranteed".
- Options (`role:"options"`): compact numbered list of up to 5 rows (name · restaurant · price · eta), each row a button "Choose" (sends "the {n}th one").

### 5.4 Follow-ups (only when valid)
Computed client-side from `dishes` + `limits` + cart:
- "Make it two" only if 2 × price ≤ budget (or no budget).
- "Something milder" only if spice ≥ 2.
- "Allow {minutes+15} min for more options" only if a chat minutes limit exists.
- "Show alternatives" only if `role:"pick"`.
Each sends plain text to Genie; nothing changes the cart directly.

### 5.5 Safety intervention (from a `blocked` trace)
- Title: "I haven't added {dish_name}" (fallback "I haven't added that dish").
- Body by code: ALLERGEN_CONFLICT → "{dish_name} lists {allergens}, which is in your allergy preferences. Your tray is unchanged." DIET_CONFLICT → "…doesn't match your {diet} preference…". BUDGET_EXCEEDED → "That would cost ₹{total}, ₹{total-budget} above your ₹{budget} limit. Your tray is unchanged." RESTAURANT_CLOSED → "{restaurant} isn't taking orders right now…".
- Show one card per **actual** blocked trace; never combine or infer extra violations.
- Buttons: ALLERGEN/DIET → **"Find alternatives without listed {allergen}s"** (e.g. "Find alternatives without listed peanuts") + "Review preferences". BUDGET → "Find cheaper options" + "Keep one" (only if qty > 1).
- `role="status"`, warning tokens, shield icon + text (never colour alone). No shake animation.

### 5.6 Tray (desktop) and quantity controls
- Header: bag icon, "Your tray", count chip. Restaurant name. Lines: name, **QuantityStepper** (− / qty / +, 44px buttons, `aria-label="Remove one Mysore Masala Dosa"`), line total. Delivery "Free". Dashed rule. Total. BudgetIndicator (bar `role="img"` aria-label "₹272 of ₹300 budget used") only when a budget exists. "Deliver to {address} · ~{eta} min". "Diet and allergens checked by the server". Button "Review order". Perforated bottom edge (CSS, decorative, `aria-hidden`).
- Stepper calls the existing session-authenticated `POST /api/commerce/update_cart_item` (quantity 0 removes). On success: replace cart from response, **clear any pending approval in UI state** (server already invalidates the preview via cart version), show the server error inline on failure (e.g. budget/allergen code → SafetyIntervention copy). Disable while busy.

### 5.7 MCP Pass / X-Ray
- Title "The Pass", subtitle "What Genie checked, in order". Live dot only while `busy`.
- Aggregate line: **"MCP execution time: {sum of ms} ms · {n} calls"** (sum of real trace `ms`; label exactly this — it excludes model time).
- Ticket states and visuals:

| State | Source | Edge / mark | Label |
|---|---|---|---|
| Processing | `traceStart` without matching `trace` | turmeric dashed edge, spinner (static under reduced motion) | "Working…" |
| Succeeded | `trace.outcome==="ok"` | cardamom, ✓ | outcome text |
| Blocked | `outcome==="blocked"` | refused red, ✕ + "Blocked by server" | code |
| Failed | `outcome==="failed"` | ink-2 grey, ! | "Didn't complete" + code |
| Awaiting confirmation | the `preview_order` ticket while an `approval` is pending | pending amber, clock | "Awaiting your confirmation" |

- Human line per tool from `copy.ts` (e.g. search: "Searched {city} with your limits. {n} restaurants matched."). Args shown only in X-Ray, as `key value · key value` from SafeArgs.
- Enter animation: opacity 0→1 + translateY 8px→0, 200ms, only when the event arrives. No staged delays.
- Diner view: last 4 tickets compact + "Open MCP X-Ray". X-Ray: all tickets of the current turn expanded; tray collapses to a one-line button "Tray · {n} items · ₹{total} · Review". Switching keeps thread, cart, scroll (state lives in `page.tsx`; toggle only changes layout).
- Mobile: strip "The Pass · {n} checks" → bottom sheet with the same tickets.

### 5.8 Checkout review
Desktop: modal `dialog` (focus trap, Esc closes, returns focus). Mobile: bottom sheet `role="dialog" aria-modal`. Contents: restaurant, items + steppers, total, address, "About {eta} min (simulated kitchen)", active preferences honoured, extra-confirmation notice when `approval.extra`.
Notice copy (replaces the old line): **"You're in control. Genie only places an order after your explicit confirmation. The server rechecks your order before placing it."**
Buttons: existing behaviour — "Place order · ₹{total}" sends `yes` + approval key; with `extra`: "Confirm ₹{total} again" + reason ("Above ₹2,000" / "Above your ₹{budget} budget"). "Not now" sends `no`. Typed "yes" in chat keeps working. No hold or drag gestures.

### 5.9 Order timeline
Steps Placed · Accepted · Preparing · Out for delivery · Delivered (Cancelled replaces the rest). Current step label + "Estimated by {time} · simulated". "Cancel order" only when `cancellable`. States: connecting, live, "Live updates paused — Refresh" (on `event: unavailable`), finished. Remove "Refresh status ↻" when SSE is live. No maps.

---

## 6. Food photography

The dataset has no images. Use **one representative photo per food category**, never per restaurant.

- Categories (≈14): dosa, idli/vada, biryani, paneer curry, dal/rice bowl, rice dish (lemon/curd/jeera), north thali, chaat, noodles/fried rice, momos, pizza/pasta, burger/sandwich, dessert/sweets, chicken curry, fish/prawn curry.
- `food-category.ts`: ordered keyword rules on dish name, then cuisine fallback. **If nothing matches, return `null` → illustrated fallback** (never a nearby unrelated photo). Unit test: D2114 → dosa; D2103 Lemon Rice → rice dish; 50 random catalogue dishes all map to a category or null, with a reviewed snapshot.
- Sourcing: photos under the Unsplash License or Pexels License (free commercial use, no paid API), or the team's own photos. Record each file's source URL, author and licence in `public/food/CREDITS.md`. Check each picture matches its category exactly (a dosa photo shows a dosa).
- Processing: crop 4:3 and 16:9, export WebP at 640w and 1280w, ≤ 120 KB each, into `public/food/<category>-{640,1280}.webp`. Render with `next/image` (`sizes`, `loading="lazy"` except the first card, `placeholder` = cream colour).
- Label on every photo: "Representative photo" (bottom-left chip). `alt` = "Representative photo of {category}".
- Fallback: an original SVG illustration (plate + steam in brand colours) with the dish name; also used if the image fails to load.
- Landing: 4–5 floating original SVG food illustrations (dosa, chilli, curry leaf, bowl, sweet) around the mascot, plus steam and sparkles (§8). These are illustrations, so they need no photo label.

---

## 7. Layout, responsive, mobile

| Width | Layout |
|---|---|
| ≥ 1280 | Two columns `minmax(0,1.85fr) minmax(340px,1fr)`; Pass under tray |
| 1024–1279 | Same, `1.5fr 1fr` |
| 768–1023 | One column; MobileTrayBar + Pass strip + sheets |
| 360–767 | Compact header (logo icon + X-Ray + avatar), chips scroll horizontally, card photo on top |

- Composer: desktop sticky at the bottom of the thread column (`position:sticky; bottom:16px`); mobile fixed bottom with tray bar joined above it; padding `env(safe-area-inset-bottom)`; root height `100dvh`; `visualViewport` resize listener lifts the composer above the keyboard; the thread gets bottom padding equal to the composer height so nothing hides behind it.
- Mobile density: cut vertical gaps to 8–12px, card photo 150px tall, headline 32px.
- No horizontal overflow at 360/390/430/768/1024/1440 (Playwright asserts `scrollWidth <= clientWidth`).
- All targets ≥ 44px.

---

## 8. Mascot

`GenieMascot` = the canvas cloche as one inline SVG; `mood` ∈ idle | listening | thinking | searching | guardrail | success | tracking; sizes 32/56/120/320.

`mood.ts` (pure, unit-tested):
- `listening` while Dictate is recording (level from the recognition's events if available, else a fixed loop)
- `searching` while any `traceStart` lacks its `trace`
- `thinking` while busy with no open trace
- `guardrail` for the turn that has a `blocked` trace (static)
- `success` once when an `order` event with status PLACED arrives (1.2s), then `tracking` while an SSE stream is live
- otherwise `idle`

CSS only: breathe 3.2s, blink every ~5s, wobble, lid lift, one hop, sparkles, clock hand. Landing adds three steam wisps (opacity/translateY loop 2.8s). Under `prefers-reduced-motion: reduce` every animation is off and each state shows its final pose. Mascot is `aria-hidden`; state changes are announced by text, not the mascot.

---

## 9. QA

### 9.1 Playwright (`e2e/`, run against `pnpm build && pnpm start` with local Postgres; Gemini key unset so the offline router runs)
1. Sign up with veg + peanut, ask intent 1 → card shows "Mysore Masala Dosa", "Sweet Corner 85", "✓ ₹28 under budget", "✓ 5 min under your limit".
2. "Add a lemon rice too" → SafetyIntervention text; tray still 1 item; X-Ray shows a Blocked ticket.
3. Stepper + → 2 items; pending approval cleared; review shows ₹544.
4. Place order via Review → timeline appears; Cancel visible while cancellable.
5. Order over ₹2,000 → second confirmation required; first click does not place.
6. Toggle X-Ray mid-conversation → thread text and scroll position unchanged.
7. Remove "Within 30 min" chip → chip pending, then gone after `limits`; Peanut chip has no remove action.
8. Widths 360/390/430/768/1024/1440: no horizontal overflow; composer visible; screenshots saved.
9. `@axe-core/playwright` on landing, ordering, review dialog: zero serious/critical violations.
10. Network log: no response body or event contains `cnf_`, `tg_`, the approval key outside the `approval` event, or the address inside trace events.

### 9.2 Checks
`pnpm lint`, `pnpm typecheck`, `pnpm test` (58 existing + new), `pnpm build`, `pnpm e2e`, offline `pnpm eval` (numbers must match or exceed 36/40, 33/33, 16/16; report honestly if not). Lighthouse (mobile) on `/` and `/` with a conversation: record Performance, Accessibility, Best Practices; target ≥ 90, report actual.

---

## 10. Deliverables before approval
1. Branch `feature/open-kitchen-ui` pushed; Vercel preview URL (preview only, not production).
2. Screenshots (desktop 1440 + mobile 390): landing, intent-1 pick with photo, X-Ray, allergen block, review dialog, high-value second confirmation, timeline, playground, evals. Before/after pairs for landing and ordering.
3. Summary: changed files, new events, test counts, Lighthouse numbers, axe results, known limitations.
4. `public/food/CREDITS.md`.

## 11. Out of scope
New design directions; schema/MCP/auth changes; new LLM providers; maps or location tracking; image generation; claiming Claude Desktop compatibility until someone tests it (landing copy: "Built on the open Model Context Protocol. Tested with MCP Inspector.").
