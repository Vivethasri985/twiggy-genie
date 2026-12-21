import { and, desc, eq } from "drizzle-orm";
import { order, restaurant } from "../../db/schema";
import { inputs, fail, type Tx } from "./rules";
export function status(
  o: typeof order.$inferSelect,
  name: string,
  now = Date.now(),
) {
  const items = o.items as { dish: { prep_minutes: number } }[];
  const unit = Number(process.env.SIM_SECONDS_PER_MINUTE || 6);
  if (!Number.isFinite(unit) || unit <= 0)
    throw new Error("Invalid simulation speed");
  const prep = Math.max(...items.map((i) => i.dish.prep_minutes));
  const event = (status: string, seconds: number) => ({
    status,
    at: new Date(o.placedAt.getTime() + seconds * 1000),
  });
  const delivery = event("DELIVERED", 40 + unit * o.etaMinutes);
  const timeline = [
    event("PLACED", 0),
    event("ACCEPTED", 20),
    event("PREPARING", 40),
    event("OUT_FOR_DELIVERY", 40 + unit * prep),
    delivery,
  ].filter((e, i) => !i || e.at.getTime() <= (o.cancelledAt?.getTime() ?? now));
  if (o.cancelledAt) timeline.push({ status: "CANCELLED", at: o.cancelledAt });
  const current = timeline.at(-1)!.status;
  return {
    id: o.id,
    status: current,
    restaurant: { id: o.restaurantId, name },
    items,
    total: o.total,
    eta_minutes: o.etaMinutes,
    placed_at: o.placedAt,
    estimated_delivery_at: delivery.at,
    delivery_address: o.addressLine,
    cancellable: ["PLACED", "ACCEPTED"].includes(current),
    timeline,
  };
}
export async function history(
  tx: Tx,
  userId: string,
  tool: string,
  raw: unknown,
) {
  const cancel =
    tool === "cancel_order" ? inputs.cancel_order.parse(raw) : undefined;
  const id =
    cancel?.order_id ??
    (tool === "track_order"
      ? inputs.track_order.parse(raw).order_id
      : undefined);
  const limit =
    tool === "list_orders" ? inputs.list_orders.parse(raw).limit : 1;
  const owned = and(
    eq(order.userId, userId),
    id ? eq(order.id, id) : undefined,
  );
  const rows = await tx
    .select({ o: order, name: restaurant.name })
    .from(order)
    .innerJoin(restaurant, eq(order.restaurantId, restaurant.id))
    .where(owned)
    .orderBy(desc(order.placedAt), order.id)
    .limit(limit);
  if (tool === "list_orders")
    return { orders: rows.map(({ o, name }) => status(o, name)) };
  if (!rows.length) fail("NOT_FOUND");
  const { o, name } = rows[0];
  const now = new Date(),
    current = status(o, name, +now);
  if (!cancel) return { order: current };
  if (o.cancelledAt) fail("ALREADY_CANCELLED");
  if (!current.cancellable)
    fail("CANCEL_NOT_ALLOWED", "Cancellation window closed", {
      status: current.status,
    });
  const [updated] = await tx
    .update(order)
    .set({
      cancelledAt: now,
      cancelReason: cancel.reason,
      statusOverride: "CANCELLED",
    })
    .where(owned)
    .returning();
  return { order: status(updated, name) };
}
