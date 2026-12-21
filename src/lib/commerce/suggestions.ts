const alternative =
  "Ask “Would you like a different eligible dish?” If yes, call get_menu with the same restrictions.";
const search =
  "Ask “Would you like another open restaurant in your city?” If yes, call search_restaurants with the same constraints.";
const preview =
  "Call view_cart, check the current items with the user, then call preview_order with the same spending cap and request fresh approval.";
const track =
  "Call track_order to check the order status before discussing any new order.";
export const suggestions: Record<string, string> = {
  UNAUTHENTICATED:
    "Ask the user to sign in or reconnect with a valid token before retrying. Never ask for credentials in chat.",
  VALIDATION_ERROR:
    "Ask the user to clarify invalid or missing values. Correct the arguments and retry the same operation.",
  NOT_FOUND:
    "Ask which item or order they meant. Use search_restaurants, get_menu, view_cart or list_orders to obtain a valid ID.",
  RESTAURANT_CLOSED: search,
  OUT_OF_DELIVERY_AREA: search,
  DIET_CONFLICT: alternative,
  ALLERGEN_CONFLICT: alternative,
  INVALID_QUANTITY:
    "Call view_cart. Ask for 1–20 units per dish across at most 15 dishes, then retry the edit.",
  CART_RESTAURANT_MISMATCH:
    "Ask “Replace your entire cart with this restaurant’s dish?” Only after approval call add_to_cart with replace_cart set to true.",
  CART_EMPTY:
    "Ask which dish to add. Call search_restaurants and then add_to_cart before preview_order.",
  BUDGET_EXCEEDED:
    "Call view_cart. Ask which quantity to reduce or dish to remove, then use update_cart_item and retry preview_order with the original cap.",
  CONFIRMATION_INVALID: preview,
  CONFIRMATION_EXPIRED: preview,
  CART_CHANGED: preview,
  CONFIRMATION_USED: track,
  CONFIRMATION_DECLINED:
    "Stop checkout. Ask whether to edit the cart. If yes, call view_cart.",
  CANCEL_NOT_ALLOWED: track,
  ALREADY_CANCELLED: track,
  RATE_LIMITED:
    "Wait until the next minute. Check view_cart or track_order before retrying any changes.",
  INTERNAL_ERROR:
    "Tell the user the result is uncertain. Check view_cart or track_order before retrying. Never automatically repeat checkout.",
};
