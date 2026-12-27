import { z } from "zod";
import { cart, dish, order, restaurant, text, n, strings } from "./data";
import type { Limits } from "./agent";
const reason = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("diet"),
    label: z.enum(["Vegetarian", "Eggetarian", "Jain-friendly"]),
  }),
  z.object({ kind: z.literal("allergen_not_listed"), allergen: text }),
  z.object({ kind: z.literal("under_budget"), amount: n }),
  z.object({ kind: z.literal("under_time"), minutes: n }),
  z.object({ kind: z.literal("spice"), level: n }),
  z.object({ kind: z.literal("open") }),
]);
const card = dish.extend({
  restaurant: restaurant.extend({
    rating: z.number().optional(),
    open: z.boolean().optional(),
  }),
  reasons: z.array(reason),
});
const dishes = z.object({
  role: z.enum(["pick", "options"]),
  items: z.array(card).max(5),
  matches: n.optional(),
});
const source = z.literal("chat").nullable();
const limits = z.object({
  budget: n.nullable(),
  minutes: n.nullable(),
  minSpice: n.nullable(),
  maxSpice: n.nullable(),
  diet: text.nullable(),
  avoid: strings,
  source: z.object({ budget: source, minutes: source }),
});
/** A group order plan: one kitchen, one dish per person, nothing added yet. */
const group = z.object({
  restaurant: z.object({ id: text, name: text, rating: z.number() }),
  seats: z
    .array(
      z.object({
        name: text.max(40),
        wants: text.max(80),
        dish: z.object({
          id: text,
          name: text,
          price: n,
          spice_level: n,
          veg_type: text,
          allergens: strings,
        }),
        reasons: z.array(text.max(40)),
      }),
    )
    .min(2)
    .max(6),
  total: n,
  budget: n.nullable(),
  eta_minutes: n,
  kitchens_checked: n,
  alternatives: n,
});
const start = z.object({ id: text, name: text });
export const detail = z
  .object({
    dish_id: text.max(80),
    dish_name: text.max(80),
    allergens: z.array(text.max(80)),
    diet: text.max(80),
    total: n,
    budget: n,
    required: z.array(text.max(80)),
    restaurant_id: text.max(80),
  })
  .partial();
const trace = start.extend({
  status: text,
  ms: n,
  arguments: z.record(text, z.union([text.max(80), n, z.boolean(), strings])),
  outcome: z.enum(["ok", "blocked", "failed", "awaiting", "neutral"]),
  detail: detail.optional(),
});
export const tracking = order.pick({
  id: true,
  status: true,
  eta_minutes: true,
  estimated_delivery_at: true,
  cancellable: true,
  timeline: true,
});
export const GenieEvent = z.union([
  z.object({ text }),
  z.object({ cart }),
  z.object({ order }),
  z.object({
    approval: text,
    extra: z.boolean().optional(),
    address: text.optional(),
    expiresAt: text.optional(),
  }),
  z.object({
    usage: z.object({ inputTokens: n.optional(), outputTokens: n.optional() }),
  }),
  z.object({ fallback: text }),
  z.object({ limits }),
  z.object({ dishes }),
  z.object({ group }),
  z.object({ trace }),
  z.object({ traceStart: start }),
]);
export type GenieEvent = z.infer<typeof GenieEvent>;
export type Cart = z.infer<typeof cart>;
export type Trace = z.infer<typeof trace>;
export type Ticket = z.infer<typeof start> | Trace;
export type Restrictions = z.infer<typeof limits>;
export type Dishes = z.infer<typeof dishes>;
export type GroupPlan = z.infer<typeof group>;
export type DishCard = z.infer<typeof card>;
export type Tracking = z.infer<typeof tracking>;
export const blocked = new Set([
  "ALLERGEN_CONFLICT",
  "DIET_CONFLICT",
  "RESTAURANT_CLOSED",
  "OUT_OF_DELIVERY_AREA",
  "BUDGET_EXCEEDED",
  "CART_RESTAURANT_MISMATCH",
]);
export function errorOutcome(code: string) {
  if (code === "CONFIRMATION_REQUIRED") return "awaiting";
  if (code === "CONFIRMATION_DECLINED") return "neutral";
  return blocked.has(code) ? "blocked" : "failed";
}
export function safeArgs(args: Record<string, unknown>) {
  const clean: Trace["arguments"] = {};
  for (const [k, v] of Object.entries(args)) {
    if (
      [
        "quantity",
        "max_price",
        "max_total",
        "max_eta_minutes",
        "limit",
        "min_spice",
        "max_spice",
      ].includes(k) &&
      typeof v === "number" &&
      Number.isSafeInteger(v)
    )
      clean[k] = v;
    if (
      ["dish_id", "new_dish_id", "old_dish_id", "restaurant_id"].includes(k) &&
      typeof v === "string" &&
      /^[DR]\d{3,5}$/.test(v)
    )
      clean[k] = v;
    if (
      k === "diet" &&
      typeof v === "string" &&
      /^(veg|jain|nonveg|eggetarian)$/.test(v)
    )
      clean[k] = v;
    if (k === "avoid_allergens" && Array.isArray(v)) {
      const allowed = v.filter(
        (a) =>
          typeof a === "string" &&
          /^(peanut|tree_nut|soy|egg|shellfish|dairy|gluten)$/.test(a),
      );
      if (allowed.length) clean[k] = allowed;
    }
  }
  return clean;
}
export function restrictions(
  l: Limits | undefined,
  p: { diet: string; allergens: string[] },
): Restrictions {
  const rank = ["nonveg", "eggetarian", "veg", "jain"];
  return {
    budget: l?.budget ?? null,
    minutes: l?.minutes ?? null,
    minSpice: l?.minSpice ?? null,
    maxSpice: l?.maxSpice ?? null,
    diet:
      l?.diet && rank.indexOf(l.diet) > rank.indexOf(p.diet) ? l.diet : p.diet,
    avoid: [...new Set([...p.allergens, ...(l?.avoid ?? [])])],
    source: {
      budget: l?.budget ? "chat" : null,
      minutes: l?.minutes ? "chat" : null,
    },
  };
}
export function present(
  d: z.infer<typeof dish>,
  r: { id: string; name: string; rating?: number; is_open?: boolean },
  l: Restrictions,
  qty = 1,
): DishCard {
  const reasons: DishCard["reasons"] = [];
  if (l.diet === "jain" && d.jain_friendly)
    reasons.push({ kind: "diet", label: "Jain-friendly" });
  else if (d.veg_type === "veg")
    reasons.push({ kind: "diet", label: "Vegetarian" });
  else if (d.veg_type === "egg" && l.diet === "eggetarian")
    reasons.push({ kind: "diet", label: "Eggetarian" });
  for (const allergen of l.avoid)
    if (!d.allergens.includes(allergen))
      reasons.push({ kind: "allergen_not_listed", allergen });
  if (l.budget && l.budget >= d.price * qty)
    reasons.push({ kind: "under_budget", amount: l.budget - d.price * qty });
  if (l.minutes && l.minutes >= d.eta_minutes)
    reasons.push({ kind: "under_time", minutes: l.minutes - d.eta_minutes });
  reasons.push({ kind: "spice", level: d.spice_level });
  if (r.is_open) reasons.push({ kind: "open" });
  return {
    ...d,
    restaurant: { id: r.id, name: r.name, rating: r.rating, open: r.is_open },
    reasons,
  };
}
