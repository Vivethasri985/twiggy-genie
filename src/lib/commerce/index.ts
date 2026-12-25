import { formatINR } from "../ui/currency";
import { createHash } from "node:crypto";
import { nanoid } from "nanoid";
import { and, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { db } from "../../db";
import {
  profile,
  cart,
  cartItem,
  dish,
  restaurant,
  orderPreview,
  order,
} from "../../db/schema";
import {
  inputs,
  fail,
  validate,
  effective,
  required,
  Problem,
  type Profile,
  type Tx,
} from "./rules";
import { catalog, output } from "./catalog";
import { history, status } from "./lifecycle";

export async function save(
  tx: Tx,
  c: typeof cart.$inferSelect,
  restaurantId: string | null,
  lines: Map<string, number>,
) {
  await tx.delete(cartItem).where(eq(cartItem.cartId, c.id));
  if (lines.size)
    await tx.insert(cartItem).values(
      [...lines].map(([dishId, quantity]) => ({
        cartId: c.id,
        dishId,
        quantity,
      })),
    );
  await tx
    .update(cart)
    .set({ version: c.version + 1, restaurantId, updatedAt: new Date() })
    .where(and(eq(cart.id, c.id), eq(cart.userId, c.userId)));
}

function edit(tool: string, raw: unknown, lines: Map<string, number>) {
  const existing = (id: string) => lines.get(id) ?? fail("NOT_FOUND");
  switch (tool) {
    case "clear_cart":
      lines.clear();
      break;
    case "remove_from_cart": {
      const { dish_id } = inputs.remove_from_cart.parse(raw);
      existing(dish_id);
      lines.delete(dish_id);
      break;
    }
    case "update_cart_item": {
      const { dish_id, quantity } = inputs.update_cart_item.parse(raw);
      existing(dish_id);
      if (quantity === 0) lines.delete(dish_id);
      else lines.set(dish_id, quantity);
      break;
    }
    case "add_to_cart": {
      const input = inputs.add_to_cart.parse(raw);
      if (input.replace_cart) lines.clear();
      for (const { dish_id, quantity } of [
        input,
        ...(input.additional_items ?? []),
      ]) {
        if (quantity < 1 || !Number.isInteger(quantity))
          fail("INVALID_QUANTITY");
        lines.set(dish_id, (lines.get(dish_id) ?? 0) + quantity);
      }
      break;
    }
    case "replace_cart_item": {
      const { old_dish_id, new_dish_id, quantity } =
        inputs.replace_cart_item.parse(raw);
      const old = existing(old_dish_id);
      lines.delete(old_dish_id);
      if (
        quantity !== undefined &&
        (quantity < 1 || !Number.isInteger(quantity))
      )
        fail("INVALID_QUANTITY");
      lines.set(new_dish_id, (lines.get(new_dish_id) ?? 0) + (quantity ?? old));
      break;
    }
  }
}
async function ownedPreview(tx: Tx, userId: string, id: string) {
  const [prev] = await tx
    .select()
    .from(orderPreview)
    .where(and(eq(orderPreview.userId, userId), eq(orderPreview.id, id)))
    .for("update");
  if (!prev) fail("CONFIRMATION_INVALID");
  if (prev.consumedAt) fail("CONFIRMATION_USED");
  if (+prev.expiresAt <= Date.now()) fail("CONFIRMATION_EXPIRED");
  return prev;
}
type Approval = "fallback" | "prompt" | "accepted";
async function checkout(
  tx: Tx,
  p: Profile,
  tool: string,
  raw: unknown,
  approval: Approval,
) {
  const userId = p.userId;
  const place =
    tool === "place_order" ? inputs.place_order.parse(raw) : undefined;
  const preview =
    tool === "preview_order" ? inputs.preview_order.parse(raw) : undefined;
  const prev = place
    ? await ownedPreview(tx, userId, place.confirmation_id)
    : undefined;
  const looking = tool === "view_cart";
  const writing = !looking && !place && !preview;
  await tx.insert(cart).values({ id: nanoid(), userId }).onConflictDoNothing();
  const [c] = await tx.select().from(cart).where(eq(cart.userId, userId));
  if (prev && (prev.cartVersion !== c.version || prev.cartId !== c.id))
    fail("CART_CHANGED");
  const stored = await tx
    .select()
    .from(cartItem)
    .where(eq(cartItem.cartId, c.id));
  const lines = new Map(stored.map((i) => [i.dishId, i.quantity]));
  edit(tool, raw, lines);
  if ((preview || place) && !lines.size) fail("CART_EMPTY");
  const rows = lines.size
    ? await tx
        .select()
        .from(dish)
        .innerJoin(restaurant, eq(dish.restaurantId, restaurant.id))
        .where(inArray(dish.id, [...lines.keys()]))
        .orderBy(dish.id)
        .for("share")
    : [];
  if (rows.length !== lines.size) fail("NOT_FOUND");
  const r = rows[0]?.restaurant;
  const items = rows.map(({ dish: d, restaurant: rest }) => {
    const quantity = lines.get(d.id)!;
    return {
      dish: output(p, rest, d),
      quantity,
      line_total: d.price * quantity,
    };
  });
  const hash = createHash("sha256")
    .update(
      JSON.stringify([r?.id, p.addressLine, p.lat, p.lng, p.budget, items]),
    )
    .digest("hex");
  if (prev && prev.cartHash !== hash) fail("CART_CHANGED");
  const removing =
    tool === "remove_from_cart" ||
    (tool === "update_cart_item" &&
      inputs.update_cart_item.parse(raw).quantity === 0);
  if (!looking && !removing) {
    for (const row of rows) {
      validate(p, row.restaurant, row.dish);
      if (
        row.restaurant.id !== r.id ||
        (tool === "replace_cart_item" && r.id !== c.restaurantId)
      )
        fail("CART_RESTAURANT_MISMATCH");
    }
    if (
      lines.size > 15 ||
      items.some(
        (i) =>
          !Number.isInteger(i.quantity) || i.quantity < 1 || i.quantity > 20,
      )
    )
      fail("INVALID_QUANTITY");
  }
  const total = items.reduce((s, i) => s + i.line_total, 0);
  const eta = Math.max(...items.map((i) => i.dish.eta_minutes));
  const snapshot = {
    restaurant: r ? { id: r.id, name: r.name } : null,
    items,
    item_count: items.reduce((s, i) => s + i.quantity, 0),
    subtotal: total,
    total,
    eta_minutes: r ? eta : null,
    version: c.version + Number(writing),
  };
  if (looking)
    return {
      cart: snapshot,
      warnings: r && !r.isOpen ? ["RESTAURANT_CLOSED"] : [],
    };
  if (writing) {
    await save(tx, c, r?.id ?? null, lines);
    return { cart: snapshot };
  }
  const flags = required(total, p.budget);
  if (preview) {
    if (preview.max_total && total > preview.max_total)
      fail("BUDGET_EXCEEDED", "Cart exceeds requested maximum", {
        total,
        max_total: preview.max_total,
      });
    const id = "cnf_" + nanoid(),
      expiresAt = new Date(Date.now() + 300000);
    const result = {
      ...snapshot,
      delivery_address: p.addressLine,
      confirmation_id: id,
      expires_at: expiresAt,
      required_confirmations: flags,
      message: `${formatINR(total)} from ${r.name}, ~${eta} min to ${p.addressLine}. Ask the user to confirm before placing.`,
    };
    await tx.insert(orderPreview).values({
      id,
      userId,
      cartId: c.id,
      cartVersion: c.version,
      cartHash: hash,
      restaurantId: r.id,
      snapshot: result,
      total,
      expiresAt,
      requiredConfirmations: flags,
    });
    return result;
  }
  if (!prev || !place) fail("CONFIRMATION_INVALID");
  const own = and(
    eq(orderPreview.id, prev.id),
    eq(orderPreview.userId, userId),
  );
  const codes = [...new Set([...flags, ...prev.requiredConfirmations])];
  if (
    codes.length &&
    approval !== "accepted" &&
    (!prev.ackRequestedAt ||
      !codes.every((code) => place.acknowledge?.some((a) => a === code)))
  ) {
    if (approval === "fallback" && !prev.ackRequestedAt)
      await tx
        .update(orderPreview)
        .set({ ackRequestedAt: new Date() })
        .where(own);
    // Return so the warning is committed before the caller receives the error.
    return new Problem(
      "CONFIRMATION_REQUIRED",
      `Confirm ${formatINR(total)} again. ${codes.includes("OVER_BUDGET") ? "Above your " + formatINR(p.budget!) + " budget. " : ""}${codes.includes("HIGH_VALUE") ? "Above ₹2,000." : ""}`,
      { required: codes, total },
      `Relay the warning and ask “Do you still want to place this ${formatINR(total)} order?” Wait for a new explicit yes. Only then call place_order again with the same confirmation_id and acknowledge set to ${JSON.stringify(codes)}. Otherwise stop.`,
    );
  }
  const now = new Date();
  const consumed = await tx
    .update(orderPreview)
    .set({
      consumedAt: now,
      confirmationsSatisfiedAt: codes.length ? now : null,
    })
    .where(
      and(
        own,
        isNull(orderPreview.consumedAt),
        gt(orderPreview.expiresAt, sql`clock_timestamp()`),
      ),
    )
    .returning({ id: orderPreview.id });
  if (!consumed.length) fail("CONFIRMATION_EXPIRED");
  const [placed] = await tx
    .insert(order)
    .values({
      id: "ord_" + nanoid(),
      userId,
      confirmationId: prev.id,
      restaurantId: r.id,
      items,
      subtotal: total,
      deliveryFee: 0,
      total,
      addressLine: p.addressLine,
      lat: p.lat,
      lng: p.lng,
      etaMinutes: eta,
      placedAt: now,
    })
    .returning();
  await save(tx, c, null, new Map());
  return { order: status(placed, r.name) };
}

export async function commerce(
  userId: string,
  tool: string,
  raw: unknown,
  ask?: (warning: string) => Promise<boolean | null>,
) {
  if (!ask || tool !== "place_order")
    return execute(userId, tool, raw, "fallback");
  try {
    return await execute(userId, tool, raw, "prompt");
  } catch (e) {
    if (!(e instanceof Problem) || e.code !== "CONFIRMATION_REQUIRED") throw e;
    // Prompt outside the transaction, then repeat all authorization and snapshot checks.
    const answer = await ask(e.message);
    if (answer === null) return execute(userId, tool, raw, "fallback");
    if (!answer) fail("CONFIRMATION_DECLINED");
    return execute(userId, tool, raw, "accepted");
  }
}
async function execute(
  userId: string,
  tool: string,
  raw: unknown,
  approval: Approval,
) {
  if (!Object.hasOwn(inputs, tool)) fail("NOT_FOUND");
  const resultInput = inputs[tool as keyof typeof inputs].safeParse(raw);
  if (!resultInput.success) {
    const issues = resultInput.error.issues.flatMap((issue) => {
      const path = issue.path.join(".");
      if (issue.code === "unrecognized_keys")
        return issue.keys.map((key) => ({
          field: [path, key].filter(Boolean).join("."),
          reason: "Unsupported field",
        }));
      const reason =
        issue.code === "invalid_union"
          ? path.endsWith("quantity")
            ? tool === "update_cart_item"
              ? "Use an integer from 0 to 20"
              : "Use an integer from 1 to 20"
            : "Use a positive whole number up to 2147483647"
          : issue.message;
      return [{ field: path || "arguments", reason }];
    });
    const fields = issues.map((i) => i.field);
    throw new Problem(
      "VALIDATION_ERROR",
      issues.map((i) => i.field + ": " + i.reason).join("; "),
      { fields },
      "Correct " +
        fields.join(", ") +
        " using the " +
        tool +
        " input schema and retry. Preserve all restrictions and approvals. If unsupported, stop and ask for clarification.",
    );
  }
  const parsed = resultInput.data;
  const reading = tool === "get_menu" || tool === "search_restaurants";
  const result = await db.transaction(async (tx) => {
    // The profile exists before the first cart. Use it as the per-user mutex.
    const [p] = await tx
      .select()
      .from(profile)
      .where(eq(profile.userId, userId))
      .for(reading ? "share" : "update");
    if (!p) fail("UNAUTHENTICATED");
    if (reading) return catalog(tx, p, tool, raw);
    if (["list_orders", "track_order", "cancel_order"].includes(tool))
      return history(tx, userId, tool, raw);
    return checkout(
      tx,
      effective(p, parsed as Parameters<typeof effective>[1]),
      tool,
      raw,
      approval,
    );
  });
  if (result instanceof Problem) throw result;
  return result;
}
