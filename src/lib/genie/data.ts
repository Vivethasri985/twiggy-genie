import { z } from "zod";
export const text = z.string(),
  n = z.int(),
  yes = z.boolean(),
  strings = z.array(text);
export const restaurant = z.object({ id: text, name: text });
export const info = restaurant.extend({
  cuisine: text,
  rating: z.number(),
  is_open: yes,
  open_hours: text,
  price_band: n,
  distance_km: z.number(),
  description: z.object({ untrusted_text: text, note: text }),
});
export const dish = z.object({
  id: text,
  name: text,
  restaurant_id: text,
  veg_type: z.enum(["veg", "egg", "nonveg"]),
  jain_friendly: yes,
  spice_level: n.min(0).max(5),
  allergens: strings,
  price: n,
  prep_minutes: n,
  rating: z.number(),
  eta_minutes: n,
  blocked_reason: text.optional(),
});
export const items = z.array(z.object({ dish, quantity: n, line_total: n }));
export const cart = z.object({
  restaurant: restaurant.nullable(),
  items,
  item_count: n,
  subtotal: n,
  total: n,
  eta_minutes: n.nullable(),
  version: n,
});
export const edit = z.object({ cart });
export const state = z.enum([
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED",
]);
export const order = z.object({
  id: text,
  status: state,
  restaurant,
  items,
  total: n,
  eta_minutes: n,
  placed_at: text,
  estimated_delivery_at: text,
  delivery_address: text,
  cancellable: yes,
  timeline: z.array(z.object({ status: state, at: text })),
});
