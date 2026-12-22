import { z } from "zod";
import { randomUUID } from "node:crypto";
import { eq, and } from "drizzle-orm";
import { db, schema } from "../../db";
import { Problem } from "../commerce/rules";
import { interpret, type Intent } from "./intent";
import { connect, type Emit } from "./client";

const { genieState: table } = schema;
export const request = z.strictObject({
  text: z.string().trim().min(1).max(500),
  approval: z.string().optional(),
  extra: z.boolean().optional(),
});
type Limits = Pick<
  Intent,
  "budget" | "minutes" | "diet" | "avoid" | "minSpice" | "maxSpice"
>;
type State = {
  limits?: Limits;
  pending?: { id: string; key: string; codes: string[]; second: boolean };
};
export async function turn(
  userId: string,
  body: z.infer<typeof request>,
  emit: Emit,
) {
  const revision = randomUUID();
  const prior = await db.transaction(async (tx) => {
    await tx
      .insert(table)
      .values({ userId, revision, state: {} })
      .onConflictDoNothing();
    const [row] = await tx
      .select()
      .from(table)
      .where(eq(table.userId, userId))
      .for("update");
    const state = row.state as State;
    // Consume the UI approval key before any remote operation.
    await tx
      .update(table)
      .set({ revision, state: { limits: state.limits } })
      .where(eq(table.userId, userId));
    return state;
  });
  const next: State = { limits: prior.limits };
  const { call, close } = await connect(userId, emit);
  const say = (text: string) => emit({ text });
  try {
    const { cart } = await call("view_cart");
    const text = body.text;
    if (/^(yes|haan|confirm|place it)[.!]?$/i.test(text)) {
      const pending = prior.pending;
      if (!pending || body.approval !== pending.key)
        return say("Please review your cart again before confirming.");
      if (pending.second && !body.extra)
        return say(
          "Use Review cart to start again. Extra approval needs the confirmation button.",
        );
      try {
        const { order } = await call("place_order", {
          confirmation_id: pending.id,
          ...(pending.second ? { acknowledge: pending.codes } : {}),
        });
        next.limits = undefined;
        await call("view_cart");
        emit({ order });
        return say(
          "Order placed at " +
            order.restaurant.name +
            ". Your estimated delivery time is " +
            order.eta_minutes +
            " minutes.",
        );
      } catch (e) {
        if (!(e instanceof Problem) || e.code !== "CONFIRMATION_REQUIRED")
          throw e;
        next.pending = { ...pending, second: true, key: randomUUID() };
        emit({ approval: next.pending.key, extra: true });
        return say(e.message + " Do you still want to place this order?");
      }
    }
    if (/^(no|stop|decline|nah|nahi)$/i.test(text))
      return say("Checkout stopped. Your cart is unchanged.");
    if (/^clear( my)? cart$/i.test(text)) {
      await call("clear_cart");
      next.limits = undefined;
      return say("Your cart is empty. What would you like instead?");
    }
    if (/^(track|where is|status)/i.test(text)) {
      const { order } = await call("track_order");
      emit({ order });
      return say(
        "Your latest order is " +
          order.status.toLowerCase().replaceAll("_", " ") +
          ".",
      );
    }
    let limits = prior.limits;
    if (!/^review cart$/i.test(text)) {
      const v = await interpret(text);
      if (v.action === "clarify")
        return say("Which dish, cuisine or flavour are you in the mood for?");
      const ranks = ["nonveg", "eggetarian", "veg", "jain"];
      const old = cart.items.length ? prior.limits : undefined;
      const diet =
        old?.diet && ranks.indexOf(old.diet) > ranks.indexOf(v.diet ?? "nonveg")
          ? old.diet
          : v.diet;
      limits = {
        diet,
        avoid: [...new Set([...(old?.avoid ?? []), ...v.avoid])],
        budget: v.budget ?? old?.budget ?? null,
        minutes: v.minutes ?? old?.minutes ?? null,
        minSpice: v.minSpice ?? old?.minSpice ?? null,
        maxSpice: v.maxSpice ?? old?.maxSpice ?? null,
      };
      const constraints = {
        diet: diet ?? undefined,
        avoid_allergens: limits.avoid,
      };
      const line = cart.items[0];
      if (v.action === "quantity" || v.action === "swap") {
        if (!line || cart.items.length !== 1)
          return say("Which dish should I change?");
        if (v.action === "quantity") {
          if (!v.quantity) return say("How many portions would you like?");
          if (limits.budget && v.quantity * line.dish.price > limits.budget)
            return say(
              "That would cost ₹" +
                v.quantity * line.dish.price +
                ", above your ₹" +
                limits.budget +
                " limit. Your cart is unchanged. Use Review cart to confirm it.",
            );
          await call("update_cart_item", {
            ...constraints,
            dish_id: line.dish.id,
            quantity: v.quantity,
          });
        } else {
          const max = /less spicy|milder/i.test(text)
            ? line.dish.spice_level - 1
            : (v.maxSpice ?? 5);
          if (max < 0)
            return say(
              "This is already at spice level zero. Would you like a different dish?",
            );
          const { dishes } = await call("get_menu", {
            ...constraints,
            restaurant_id: line.dish.restaurant_id,
            max_spice: max,
          });
          const target = /\b(?:for|with) (.+)$/i.exec(text)?.[1];
          const words =
            target && !/less spicy|milder/.test(target)
              ? target.toLowerCase().split(/\s+/)
              : [];
          const d = dishes
            .filter(
              (d) =>
                d.id !== line.dish.id &&
                words.every((w) => d.name.toLowerCase().includes(w)) &&
                d.price * line.quantity <= (limits?.budget ?? Infinity) &&
                d.eta_minutes <= (limits?.minutes ?? Infinity),
            )
            .sort((a, b) => b.rating - a.rating)[0];
          if (!d)
            return say(
              "I couldn’t find a suitable swap here. Would you like to try another restaurant?",
            );
          await call("replace_cart_item", {
            ...constraints,
            old_dish_id: line.dish.id,
            new_dish_id: d.id,
          });
          limits.minSpice = null;
          limits.maxSpice = max;
        }
      } else {
        const quantity = v.quantity ?? 1;
        const price = limits.budget
          ? Math.floor((limits.budget - cart.total) / quantity)
          : undefined;
        if (price !== undefined && price <= 0)
          return say(
            "That leaves no room in your budget. Which item would you like to change?",
          );
        const { results } = await call("search_restaurants", {
          ...constraints,
          query: v.query,
          min_spice: v.minSpice ?? undefined,
          max_spice: v.maxSpice ?? undefined,
          max_price: price,
          max_eta_minutes: limits.minutes ?? undefined,
          limit: 25,
        });
        const r = results.find(
          (r) => !cart.restaurant || cart.restaurant.id === r.id,
        );
        const d = r?.matching_dishes[0];
        if (!d)
          return say(
            "I couldn’t find a match with those restrictions" +
              (cart.restaurant ? " at " + cart.restaurant.name : "") +
              ". Would you like to try a different dish?",
          );
        await call("add_to_cart", { ...constraints, dish_id: d.id, quantity });
        say(
          d.name +
            " · " +
            d.veg_type +
            " · spice " +
            d.spice_level +
            "/5 · ★ " +
            d.rating +
            "\n",
        );
      }
      next.limits = limits;
    }
    const preview = await call("preview_order", {
      diet: limits?.diet ?? undefined,
      avoid_allergens: limits?.avoid,
      max_total: limits?.budget ?? undefined,
    });
    if (limits?.minutes && preview.eta_minutes > limits.minutes)
      return say(
        "This cart exceeds your delivery time limit. Which item should we change?",
      );
    next.pending = {
      key: randomUUID(),
      id: preview.confirmation_id,
      codes: preview.required_confirmations,
      second: false,
    };
    emit({ approval: next.pending.key, address: preview.delivery_address });
    say(
      preview.items.map((i) => i.quantity + " × " + i.dish.name).join(", ") +
        " from " +
        preview.restaurant.name +
        " for ₹" +
        preview.total +
        ". About " +
        preview.eta_minutes +
        " min to " +
        preview.delivery_address +
        ". Place this order?",
    );
  } catch (e) {
    if (!(e instanceof Problem)) throw e;
    say(
      (
        {
          BUDGET_EXCEEDED:
            "This cart exceeds your spending limit. Would you like fewer portions?",
          CART_EMPTY: "Your cart is empty. What would you like to eat?",
          CART_CHANGED: "Your cart changed. Review it again to continue.",
          NOT_FOUND: "I couldn’t find that order.",
        } as Record<string, string>
      )[e.code] ?? e.message,
    );
  } finally {
    await close();
    await db
      .update(table)
      .set({ state: next })
      .where(and(eq(table.userId, userId), eq(table.revision, revision)));
  }
}
