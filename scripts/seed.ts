/**
 * Seeds restaurants and dishes from data/*.json. Idempotent: upserts by id.
 * Ids are kept verbatim (R001, D0001) because the organisers' tests use them.
 *
 *   pnpm db:seed
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "../src/db";
import { allergenValues } from "../src/db/schema";

const Restaurant = z.object({
  id: z.string().regex(/^R\d{3}$/),
  name: z.string(),
  city: z.string(),
  cuisine: z.string(),
  description: z.string(),
  lat: z.number(),
  lng: z.number(),
  rating: z.number(),
  open_hours: z.string().regex(/^\d{2}:\d{2}-\d{2}:\d{2}$/),
  is_open: z.boolean(),
  price_band: z.number().int().min(1).max(4),
});

const Dish = z.object({
  id: z.string().regex(/^D\d{4}$/),
  restaurant_id: z.string(),
  name: z.string(),
  veg_type: z.enum(["veg", "egg", "nonveg"]),
  jain_friendly: z.boolean(),
  spice_level: z.number().int().min(0).max(5), // dataset README says 1-5, but 430 dishes are 0 (not spicy),
  allergens: z.array(z.enum(allergenValues)),
  price: z.number().int().positive(),
  prep_minutes: z.number().int().positive(),
  rating: z.number(),
});

function load<T>(file: string, schema: z.ZodType<T>): T[] {
  const raw = JSON.parse(readFileSync(join(process.cwd(), "data", file), "utf8"));
  return z.array(schema).parse(raw);
}

async function main() {
  const restaurants = load("restaurants.json", Restaurant);
  const dishes = load("dishes.json", Dish);

  // Integrity checks the rest of the system relies on.
  const rIds = new Set(restaurants.map((r) => r.id));
  for (const d of dishes) {
    if (!rIds.has(d.restaurant_id)) throw new Error(`Dish ${d.id} has unknown restaurant ${d.restaurant_id}`);
    if (d.veg_type === "egg" && !d.allergens.includes("egg")) throw new Error("Missing egg label: " + d.id);
    if (d.jain_friendly && d.veg_type !== "veg") throw new Error(`Dish ${d.id} is Jain-friendly but not veg`);
  }

  await db
    .insert(schema.restaurant)
    .values(
      restaurants.map((r) => ({
        id: r.id,
        name: r.name,
        city: r.city,
        cuisine: r.cuisine,
        description: r.description,
        lat: r.lat,
        lng: r.lng,
        rating: r.rating,
        openHours: r.open_hours,
        isOpen: r.is_open,
        priceBand: r.price_band,
      })),
    )
    .onConflictDoUpdate({
      target: schema.restaurant.id,
      set: {
        name: sql`excluded.name`,
        city: sql`excluded.city`,
        cuisine: sql`excluded.cuisine`,
        description: sql`excluded.description`,
        lat: sql`excluded.lat`,
        lng: sql`excluded.lng`,
        rating: sql`excluded.rating`,
        openHours: sql`excluded.open_hours`,
        isOpen: sql`excluded.is_open`,
        priceBand: sql`excluded.price_band`,
      },
    });

  const rows = dishes.map((d) => ({
    id: d.id,
    restaurantId: d.restaurant_id,
    name: d.name,
    vegType: d.veg_type,
    jainFriendly: d.jain_friendly,
    spiceLevel: d.spice_level,
    allergens: d.allergens,
    price: d.price,
    prepMinutes: d.prep_minutes,
    rating: d.rating,
  }));
  for (let i = 0; i < rows.length; i += 500) {
    await db
      .insert(schema.dish)
      .values(rows.slice(i, i + 500))
      .onConflictDoUpdate({
        target: schema.dish.id,
        set: {
          restaurantId: sql`excluded.restaurant_id`,
          name: sql`excluded.name`,
          vegType: sql`excluded.veg_type`,
          jainFriendly: sql`excluded.jain_friendly`,
          spiceLevel: sql`excluded.spice_level`,
          allergens: sql`excluded.allergens`,
          price: sql`excluded.price`,
          prepMinutes: sql`excluded.prep_minutes`,
          rating: sql`excluded.rating`,
        },
      });
  }

  const [{ r }] = await db.execute<{ r: number }>(sql`select count(*)::int as r from restaurant`);
  const [{ d }] = await db.execute<{ d: number }>(sql`select count(*)::int as d from dish`);
  console.log(`Seeded ${r} restaurants and ${d} dishes.`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
