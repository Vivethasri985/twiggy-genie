# Open Kitchen UI — Stage 1 proposal

Status: **awaiting design approval.** Nothing in `main` or production has changed.
Baseline audited: `b5587418` (main).
Previews: the "Open Kitchen · Stage 1" page of the *Twiggy Genie design directions* canvas (A–E plus mascot states).

> Branch note: `feature/open-kitchen-ui` must be created by whoever has push access (Codex). The prototypes live on the design canvas, so no branch was needed for Stage 1.

---

## 1. Frontend audit (b558741)

| File | Lines | What it does | Verdict |
|---|---:|---|---|
| `src/app/page.tsx` | 412 | Entire chat UI: profile load, NDJSON stream reader, message list, approval buttons, cart aside, mobile drawer, SSE tracking | Works, but one component. Split it (§3). Logic is sound; keep the stream reader and approval flow as-is. |
| `src/app/genie.css` | 375 | All chat styles; 2 tokens (`--ink`, `--rule`), hard-coded colours elsewhere | Replace with tokens (§2). |
| `src/app/globals.css` | 20 | Starter template; body falls back to **Arial** | Replace. |
| `src/app/voice.tsx` | 120 | `Dictate` (Web Speech, en-IN, review-before-send) and `ReadReply` | Keep logic; restyle; add a listening level for the mascot. |
| `src/app/settings/tokens/page.tsx` | 264 | Sign-up, sign-in, profile and MCP tokens on one page | Split visually into tabs; keep the route. |
| `src/app/playground/page.tsx` | 146 | Real safety checks (REST + MCP) | Restyle only. |
| `src/app/evals/page.tsx` | 73 | Hosted / local / offline reports | Restyle; keep every run and failure visible. |

Findings worth fixing during the redesign:
- **No frontend tests.** 58 tests cover the server only. Add a Playwright smoke (sign-up → order → refusal → place → track) before refactoring `page.tsx`.
- Emoji in prompt cards; `Refresh status ↻` button despite SSE; the trace `<details>` shows raw JSON.
- `aria-live="polite"` on the whole history re-announces streaming text; move it to a single status region.
- Every stream chunk re-renders the full history (`setMessages([...messages])`); memoise past turns.

## 2. Design system

### Colour tokens (AA-checked)

| Token | Hex | Use | Contrast |
|---|---|---|---|
| `--porcelain` | `#FFFAF3` | Page ground | — |
| `--cream` | `#F5EEE3` | Soft surfaces, chips | — |
| `--line` | `#E7DED0` | Borders | — |
| `--ink` | `#24211E` | Body text | 15.4:1 on porcelain |
| `--muted` | `#6B655E` | Secondary text | 5.5:1 |
| `--forest` | `#12382C` | Headings, user bubble, the Pass | white 12.9:1 |
| `--saffron` | `#C2471A` | **Buttons and orange text** | white 5.0:1, porcelain 4.8:1 |
| `--burnt` | `#E85D24` | Display italics ≥ 24 px, mascot only | 3.4:1, large text only |
| `--turmeric` | `#F2A33A` | Decoration only (sparkles, knob) | never text |
| `--cardamom` | `#237653` | OK states | 5.3:1 |
| `--ok-bg` / `--ok-fg` | `#E7F3EC` / `#1E6B4A` | "Why" chips | 5.7:1 |
| `--warn` | `#BD352D`, text `#9C2B24` on `#FBECE9` | Refusals | AA |

**Departure from the brief:** `#E85D24` fails AA for body text (3.4:1) and for white text on a button (3.5:1). Buttons and small orange text use `--saffron #C2471A`. `#E85D24` stays for the big italic "fits." and the mascot.

### Type
- **Newsreader** 500 / italic: editorial headings (44 px desktop, 34 px mobile), dish names.
- **Plus Jakarta Sans** 400–700: interface and conversation (16 px body, 13 px chips).
- **IBM Plex Mono** 400/600: tickets, ids, timings.
- Install via `@fontsource/*` and load with `next/font/local`, so there's no runtime Google Fonts dependency. Latin subset only.
- `font-variant-numeric: tabular-nums` on prices, totals, timers.

### Spacing, radii, elevation
- 4-px base: 4, 8, 12, 16, 20, 24, 32, 48, 64.
- Radii: chip 8, button 999 (pill) or 16, card 24, sheet 28.
- Shadows: `0 1px 2px #24211E14, 0 12px 32px #24211E0D` for cards; nothing heavier.

## 3. Component hierarchy

```
app/page.tsx                    (data + stream only, ~120 lines)
└─ AppShell                      header, location, XRayToggle, avatar
   ├─ ConstraintBar              ConstraintChip (profile = locked, chat = removable)
   ├─ ConversationThread         memoised turns
   │  ├─ MessageBubble (user)
   │  └─ GenieTurn
   │     ├─ GenieMascot          mood from stream state
   │     ├─ ReplyText            streaming, single live region
   │     ├─ DishRecommendation   photo + WhyThisPick + ContextActions
   │     ├─ SafetyIntervention   from refusal traces
   │     ├─ TurnTraceSummary     X-Ray only: "4 MCP calls · 891 ms"
   │     └─ OrderTimeline        SSE
   ├─ VoiceComposer              Dictate + input + send
   └─ SidePanel
      ├─ ReceiptCart             BudgetIndicator, Perforation, Review button
      ├─ CheckoutReview          dialog / MobileCartSheet
      └─ MCPPass                 ToolTicket[] (compact in Diner, expanded in X-Ray)
```

X-Ray is a **view mode on the same tree**, not a route. Conversation, cart, selection and scroll position are untouched. In X-Ray the receipt collapses to a one-line bar and the Pass expands, so there are never three competing columns.

## 4. Backend integration

### Already available (no backend change)

| UI | Source |
|---|---|
| Thread text | `{ text }` |
| Tickets: tool, status, duration, arguments | `{ trace: { name, arguments, ms, status } }` (`confirmation_id` already stripped) |
| Receipt, budget bar, "Why" chips for **cart items** | `{ cart }` (dish: veg_type, jain_friendly, allergens, price, eta_minutes, spice_level, rating) + `/api/profile` |
| Review surface | `{ approval, extra, address }` + `cart` |
| Refusal card | a trace whose `status` is an error code (e.g. `ALLERGEN_CONFLICT`) |
| Order timeline | `{ order }` + SSE `/api/tracking` |
| Fallback notice | `{ fallback }` |

### Proposed additions (need your OK; all additive, no schema change)

1. **`{ dishes: { role: "pick" | "options", items: Dish[] } }`** from `agent.ts`, carrying the compact dishes it shows. Without this, the recommendation card can only be drawn after the dish is in the cart, and "Show me options" stays plain text.
2. **`{ limits: { budget, minutes, minSpice, maxSpice, diet, avoid } }`** after each turn, from `agent.ts`'s computed limits, to drive the ConstraintBar. Removing a chat chip sends a normal message ("remove the 30 minute limit"); the chip updates only when the next `limits` event confirms it.
3. **Refusal detail on error traces**: add the existing `error.details` (dish_id, allergens, total) to the trace event, so the card can say "lists peanut" without parsing text.
4. **SSE payload**: send `eta_minutes`, `estimated_delivery_at` and `timeline` (already in `track_order`'s output) alongside `{ id, status }`.

Never sent to the browser: bearer or session tokens, raw confirmation ids, API keys. Approval keys stay in memory only, as today.

## 5. Animation strategy
- CSS keyframes only; no animation library. Mascot is one inline SVG with seven mood classes (idle, listening, thinking, searching, guardrail, success, tracking).
- Mood comes from real state: `busy` + no trace = thinking; trace in flight = searching; refusal trace = guardrail (no motion); `order` event = success once; active SSE = tracking.
- Tickets fade and slide in 8 px over 200 ms as trace events arrive. No fake staging delays.
- Receipt lines "print" in 180 ms on cart change. Success stamp after placement, 300 ms.
- Everything stops under `prefers-reduced-motion`, with the final state shown.

## 6. Responsive strategy

| Width | Layout |
|---|---|
| ≥ 1280 | Two columns, 65/35. Pass under the receipt. |
| 1024 | Same, 60/40, chips wrap. |
| 768 | One column. Receipt becomes a sticky bottom bar opening a sheet; the Pass becomes a one-line strip opening a sheet. |
| 360–430 | Compact header, horizontally scrolling chips, sticky bar + composer with `env(safe-area-inset-bottom)`, `100dvh`, `visualViewport` listener so the composer stays above the keyboard. |

All targets ≥ 44 px; no horizontal overflow (Playwright checks each width).

## 7. Asset strategy
- No dish photos exist in the dataset. Photographing 3,000 dishes isn't possible, so use **one illustrative photo per food category** (dosa, biryani, paneer curry, fried rice, noodles, chaat, dessert, salad, seafood curry; about 12), matched by keyword with a cuisine fallback.
- Source: Unsplash licence (free commercial use, no attribution required), or your own photos. Each card is labelled **"Illustrative photo"**.
- Ship as local WebP at 640/1280 px with `next/image`, `sizes`, lazy loading and a cream placeholder. No image API.

## 8. Accessibility
- One `aria-live="polite"` status for Genie's latest reply; tickets get a summary live message ("4 checks done").
- Review is a real `dialog` with a focus trap and Escape to close. **No hold or drag gesture**: confirmation is a normal button, and high-value orders get a second, explicit button.
- X-Ray toggle uses `aria-pressed`; constraint chips are buttons with labels like "Remove ₹300 limit".
- Wording rules: "Peanut **not listed**", never "peanut-free"; "~25 min", never a guarantee; the tracker says "simulated kitchen".

## 9. Risks
| Risk | Mitigation |
|---|---|
| Refactoring `page.tsx` breaks checkout | Playwright smoke first; keep the stream reader and approval code verbatim |
| Additions 1–4 slip | Card falls back to cart data; chips fall back to the profile; tracker to status only |
| Four days to Sunday | Order of work below; landing and the dashboards are last |
| Photo licensing questions | Category photos with a clear label, or drop photos for the illustrated placeholder |

## 10. Plan after approval
- **Wed:** tokens, fonts, AppShell, ConversationThread split, Playwright smoke.
- **Thu:** DishRecommendation, WhyThisPick, ReceiptCart, CheckoutReview, SafetyIntervention, events 1–3.
- **Fri:** MCPPass + X-Ray, mascot moods, mobile sheets, OrderTimeline + event 4.
- **Sat:** landing, auth/profile, playground and evals restyle, accessibility pass, Lighthouse, screenshots.
