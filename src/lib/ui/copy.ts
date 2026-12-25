import type { Ticket, DishCard } from "../genie/events";
export const quickSearchNotice =
  "Switched to quick search to keep things moving.";
const summaries: Record<string, string> = {
  view_cart: "Read your tray.",
  get_menu: "Checked the restaurant menu.",
  add_to_cart: "Added to your tray after server checks.",
  update_cart_item: "Changed the quantity.",
  remove_from_cart: "Removed an item.",
  replace_cart_item: "Swapped the item.",
  clear_cart: "Emptied your tray.",
  preview_order: "Prepared your order for review.",
  place_order: "Placed the approved order.",
  track_order: "Checked the latest status.",
  cancel_order: "Cancelled the order.",
  list_orders: "Read recent orders.",
};
export function describe(t: Ticket, city: string) {
  if (!("outcome" in t)) return "Working…";
  if (t.outcome === "awaiting") return "Awaiting your second confirmation";
  if (t.outcome === "neutral") return "Not placed — you chose not to continue.";
  if (t.outcome === "blocked") return "Blocked by server";
  if (t.outcome === "failed") return "Didn't complete";
  if (t.name === "search_restaurants")
    return "Searched " + city + " with your limits. " + t.status + " matched.";
  return summaries[t.name] ?? t.status;
}

export function dishSummary(
  d: Pick<DishCard, "name" | "veg_type" | "spice_level" | "rating">,
) {
  return (
    d.name +
    " · " +
    d.veg_type +
    " · spice " +
    d.spice_level +
    "/5 · ★ " +
    d.rating
  );
}
