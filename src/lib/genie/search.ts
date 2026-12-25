import { and, eq, ilike, sql } from "drizzle-orm";
import type { z } from "zod";
import { db, schema } from "../../db";
import { output } from "../commerce/catalog";
import { blocked, effective, inputs, type Profile } from "../commerce/rules";
import { formatINR } from "../ui/currency";
import type { connect } from "./client";

type Search = z.input<typeof inputs.search_restaurants>;
type Call = Awaited<ReturnType<typeof connect>>["call"];

export function genieSearch(call: Call, profile: Profile) {
  return async (args: Search) => {
    // Search accepts at most 100 characters; long chat messages must not crash.
    if (args.query && args.query.length > 100)
      args = {
        ...args,
        query: args.query.slice(0, 100).replace(/\s+\S*$/, ""),
      };
    const result = await call("search_restaurants", args);
    const explanation =
      !result.results.length && profile?.city
        ? await explain(profile, inputs.search_restaurants.parse(args))
        : undefined;
    return { ...result, explanation };
  };
}

async function explain(
  profile: Profile,
  args: z.output<typeof inputs.search_restaurants>,
) {
  const terms = args.query
    ?.toLowerCase()
    .match(/[\p{L}\p{N}\p{M}]+/gu)
    ?.filter(
      (word) =>
        !/^(order|food|please|spicy|me|some|something|get|a|an|the|for|from)$/.test(
          word,
        ),
    );
  if (!terms?.length) return;
  const { restaurant: r, dish: d } = schema;
  const rows = await db
    .select()
    .from(r)
    .innerJoin(d, eq(r.id, d.restaurantId))
    .where(
      and(
        eq(r.city, profile.city),
        ...terms.map((term) => ilike(d.name, "%" + term + "%")),
      ),
    )
    .orderBy(sql`length(${d.name})`, d.id);

  const p = effective(profile, args);
  // Keep the shortest matching name for each reason, then choose by priority.
  const reasons: string[] = [];
  for (const { restaurant, dish } of rows) {
    const name = dish.name + " at " + restaurant.name;
    const allergen = dish.allergens.find((a) => p.allergens.includes(a));
    if (allergen)
      return (
        name +
        " lists " +
        allergen +
        ", an allergen you've excluded. Want alternatives without " +
        allergen +
        "?"
      );
    if (blocked(p, dish)) {
      const diet =
        p.diet === "veg"
          ? "vegetarian"
          : p.diet === "jain"
            ? "Jain-friendly"
            : "eggetarian";
      reasons[0] ??=
        name + " isn't " + diet + ". Want " + diet + " alternatives?";
    } else if (!restaurant.isOpen)
      reasons[1] ??=
        name +
        " is unavailable because the restaurant is closed. Want alternatives from open restaurants?";
    else if (args.max_price != null && dish.price > args.max_price)
      reasons[2] ??=
        name +
        " costs " +
        formatINR(dish.price) +
        ", above your budget. Want cheaper alternatives?";
    else if (args.max_eta_minutes != null) {
      const eta = output(p, restaurant, dish).eta_minutes;
      if (eta > args.max_eta_minutes)
        reasons[3] ??=
          name +
          " takes about " +
          eta +
          " minutes, beyond your time limit. Want faster alternatives?";
    }
  }
  return reasons.find(Boolean);
}
