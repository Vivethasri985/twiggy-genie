import { suggestions } from "./suggestions";
import { z } from "zod";
import {
  allergenValues,
  dietEnum,
  dish,
  profile,
  restaurant,
} from "../../db/schema";
import { normaliseCity, CITY_CENTRES } from "../cities";
export type Profile = typeof profile.$inferSelect;
export type Dish = typeof dish.$inferSelect;
export type Restaurant = typeof restaurant.$inferSelect;
export class Problem extends Error {
  constructor(
    public code: string,
    message: string = code.replaceAll("_", " ").toLowerCase(),
    public details?: unknown,
    public suggestion = suggestions[code] ?? suggestions.INTERNAL_ERROR,
  ) {
    super(message);
  }
}
export function fail(code: string, message?: string, details?: unknown): never {
  throw new Problem(code, message, details);
}
const diet = z
  .string()
  .trim()
  .toLowerCase()
  .transform((s) => s.replace(/^non[-_]veg$/, "nonveg"))
  .pipe(z.enum(dietEnum.enumValues));
const allergens = z
  .array(z.string().trim().toLowerCase().pipe(z.enum(allergenValues)))
  .max(20);
const money = z.int().positive().max(2147483647);
export const credentials = z.strictObject({
  diet,
  allergens: allergens.default([]),
  city: z.string().transform((s, ctx) => {
    const city = normaliseCity(s);
    if (!city) {
      ctx.addIssue({ code: "custom", message: "Unknown city" });
      return z.NEVER;
    }
    return city;
  }),
  budget: money.nullish(),
});
export const details = credentials
  .extend({
    address: z.string().trim().min(1).max(300).optional(),
    lat: z.number().min(-90).max(90).optional(),
    lng: z.number().min(-180).max(180).optional(),
  })
  .refine((x) => (x.lat == null) === (x.lng == null));
export function profileData(userId: string, v: z.output<typeof details>) {
  const center = CITY_CENTRES[v.city];
  return {
    userId,
    diet: v.diet,
    city: v.city,
    allergens: v.allergens,
    budget: v.budget ?? null,
    addressLine: v.address ?? center.address,
    lat: v.lat ?? center.lat,
    lng: v.lng ?? center.lng,
  };
}
const extra = { diet: diet.optional(), avoid_allergens: allergens.optional() };
type Extra = { diet?: Profile["diet"]; avoid_allergens?: string[] };
export function effective(p: Profile, v: Extra) {
  const rank = ["nonveg", "eggetarian", "veg", "jain"];
  return {
    ...p,
    diet:
      v.diet && rank.indexOf(v.diet) > rank.indexOf(p.diet) ? v.diet : p.diet,
    allergens: [...new Set([...p.allergens, ...(v.avoid_allergens ?? [])])],
  };
}
export function blocked(p: Profile, d: Dish) {
  if (
    (p.diet === "veg" && d.vegType !== "veg") ||
    (p.diet === "eggetarian" && d.vegType === "nonveg") ||
    (p.diet === "jain" && (!d.jainFriendly || d.vegType !== "veg"))
  )
    return "DIET_CONFLICT";
  if (d.allergens.some((a) => p.allergens.includes(a)))
    return "ALLERGEN_CONFLICT";
}
export function validate(p: Profile, r: Restaurant, d: Dish) {
  if (!r.isOpen) fail("RESTAURANT_CLOSED");
  if (p.city !== r.city) fail("OUT_OF_DELIVERY_AREA");
  const code = blocked(p, d);
  if (code)
    fail(
      code,
      code === "DIET_CONFLICT"
        ? "Dish conflicts with your diet"
        : "Dish contains an excluded allergen",
      {
        dish_id: d.id,
        allergens: d.allergens.filter((a) => p.allergens.includes(a)),
      },
    );
}
// Do not use Number coercion on booleans, null, blanks, hex or exponents.
const decimal = z
  .string()
  .regex(/^[0-9]+$/)
  .max(16)
  .transform(Number)
  .pipe(z.int());
const amount = z.union([money, decimal.pipe(money)]);
const id = z.string().min(1).max(128),
  quantity = z.union([z.number(), decimal]),
  limit = z.int().min(1).max(25);
const ack = z.enum(["OVER_BUDGET", "HIGH_VALUE"]);
const spice = z.int().min(0).max(5).optional();
const range = { min_spice: spice, max_spice: spice };
function ordered(v: { min_spice?: number; max_spice?: number }) {
  return (v.min_spice ?? 0) <= (v.max_spice ?? 5);
}
export const inputs = {
  search_restaurants: z
    .strictObject({
      ...range,
      ...extra,
      city: id
        .optional()
        .describe("Informational only. Search uses your profile city."),
      query: z.string().trim().max(200).optional(),
      cuisine: id.optional(),
      veg_only: z.boolean().optional(),
      max_price: amount.optional(),
      min_rating: z.number().min(0).max(5).optional(),
      max_eta_minutes: amount.optional(),
      include_closed: z.boolean().optional(),
      limit: limit.default(10),
    })
    .refine(ordered, {
      path: ["max_spice"],
      message: "Must be at least min_spice",
    }),
  get_menu: z
    .strictObject({
      ...range,
      ...extra,
      restaurant_id: id,
      include_ineligible: z.boolean().optional(),
    })
    .refine(ordered, {
      path: ["max_spice"],
      message: "Must be at least min_spice",
    }),
  add_to_cart: z.strictObject({
    ...extra,
    restaurant_id: id
      .optional()
      .describe("Informational only. The dish determines the restaurant."),
    dish_id: id,
    quantity: quantity.default(1),
    replace_cart: z.boolean().optional(),
    additional_items: z
      .array(
        z.strictObject({
          dish_id: id,
          quantity: z.union([
            z.int().min(1).max(20),
            decimal.pipe(z.int().min(1).max(20)),
          ]),
        }),
      )
      .max(14)
      .optional(),
  }),
  update_cart_item: z.strictObject({ ...extra, dish_id: id, quantity }),
  remove_from_cart: z.strictObject({ dish_id: id }),
  replace_cart_item: z.strictObject({
    ...extra,
    old_dish_id: id,
    new_dish_id: id,
    quantity: quantity.optional(),
  }),
  clear_cart: z.strictObject({}),
  view_cart: z.strictObject({}),
  preview_order: z.strictObject({ ...extra, max_total: amount.optional() }),
  place_order: z.strictObject({
    confirmation_id: id,
    acknowledge: z.array(ack).max(2).optional(),
  }),
  track_order: z.strictObject({ order_id: id.optional() }),
  cancel_order: z.strictObject({
    order_id: id,
    reason: z.string().max(300).optional(),
  }),
  list_orders: z.strictObject({ limit: limit.default(5) }),
};
export type Tx = Parameters<
  Parameters<typeof import("../../db").db.transaction>[0]
>[0];
export function required(total: number, budget: number | null) {
  const flags: string[] = [];
  if (budget !== null && total > budget) flags.push("OVER_BUDGET");
  if (total > 2000) flags.push("HIGH_VALUE");
  return flags;
}
