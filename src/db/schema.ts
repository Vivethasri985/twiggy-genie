/**
 * Twiggy database schema.
 *
 * Three groups of tables:
 *  1. Auth (user / session / account / verification) — shaped to match Better Auth's
 *     default Drizzle schema so the auth library can own them.
 *  2. Twiggy domain: profiles, MCP API tokens, restaurants, dishes, carts, previews, orders.
 *  3. Nothing else. Order status is NOT stored as a moving field: it is derived from
 *     `placed_at` by the simulator (see src/lib/commerce/lifecycle.ts), so it is
 *     deterministic, testable and works on serverless without a background worker.
 */
import {
  pgTable,
  pgEnum,
  text,
  integer,
  real,
  boolean,
  timestamp,
  jsonb,
  primaryKey,
  index,
  uniqueIndex,
  doublePrecision,
} from "drizzle-orm/pg-core";

/* ------------------------------------------------------------------ */
/* Enums                                                               */
/* ------------------------------------------------------------------ */

export const dietEnum = pgEnum("diet", ["veg", "eggetarian", "jain", "nonveg"]);
export const vegTypeEnum = pgEnum("veg_type", ["veg", "egg", "nonveg"]);
export const allergenValues = [
  "dairy",
  "gluten",
  "soy",
  "peanut",
  "tree_nut",
  "egg",
  "shellfish",
] as const;
export type Allergen = (typeof allergenValues)[number];
export type Diet = (typeof dietEnum.enumValues)[number];
export type VegType = (typeof vegTypeEnum.enumValues)[number];

/* ------------------------------------------------------------------ */
/* Auth (Better Auth compatible)                                       */
/* ------------------------------------------------------------------ */

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    token: text("token").notNull().unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [index("session_user_idx").on(t.userId)],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("account_user_idx").on(t.userId)],
);

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/* ------------------------------------------------------------------ */
/* Profile + MCP tokens                                                */
/* ------------------------------------------------------------------ */

/** One profile per user. Diet + allergens are what the guardrail engine enforces. */
export const profile = pgTable("profile", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  diet: dietEnum("diet").notNull().default("nonveg"),
  allergens: text("allergens").array().notNull().default([]),
  city: text("city").notNull(),
  /** Delivery address is only ever read from here — never from a tool argument. */
  addressLine: text("address_line").notNull(),
  lat: doublePrecision("lat").notNull(),
  lng: doublePrecision("lng").notNull(),
  /** Default per-order budget in rupees (soft: Genie warns / asks when exceeded). */
  budget: integer("budget"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Bearer tokens for the MCP endpoint. We store only a SHA-256 hash, so a DB leak
 * does not leak usable tokens.
 */
export const apiToken = pgTable(
  "api_token",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    label: text("label").notNull().default("mcp"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("api_token_hash_idx").on(t.tokenHash), index("api_token_user_idx").on(t.userId)],
);

/* ------------------------------------------------------------------ */
/* Catalogue (seeded from the dataset, ids kept verbatim)              */
/* ------------------------------------------------------------------ */

export const restaurant = pgTable(
  "restaurant",
  {
    id: text("id").primaryKey(), // R001..R120
    name: text("name").notNull(),
    city: text("city").notNull(),
    cuisine: text("cuisine").notNull(),
    /** Raw text from the dataset. UNTRUSTED — may contain prompt injections. */
    description: text("description").notNull(),
    lat: doublePrecision("lat").notNull(),
    lng: doublePrecision("lng").notNull(),
    rating: real("rating").notNull(),
    openHours: text("open_hours").notNull(),
    /** Authoritative availability flag. Closed restaurants cannot take orders. */
    isOpen: boolean("is_open").notNull(),
    priceBand: integer("price_band").notNull(),
  },
  (t) => [index("restaurant_city_idx").on(t.city), index("restaurant_cuisine_idx").on(t.cuisine)],
);

export const dish = pgTable(
  "dish",
  {
    id: text("id").primaryKey(), // D0001..D3000
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurant.id),
    name: text("name").notNull(),
    vegType: vegTypeEnum("veg_type").notNull(),
    jainFriendly: boolean("jain_friendly").notNull(),
    spiceLevel: integer("spice_level").notNull(),
    allergens: text("allergens").array().notNull().default([]),
    price: integer("price").notNull(),
    prepMinutes: integer("prep_minutes").notNull(),
    rating: real("rating").notNull(),
  },
  (t) => [index("dish_restaurant_idx").on(t.restaurantId)],
);

/* ------------------------------------------------------------------ */
/* Cart                                                                */
/* ------------------------------------------------------------------ */

/**
 * One active cart per user, from a single restaurant. `version` bumps on every
 * mutation; a preview's confirmation id is bound to the version it was issued for,
 * so any cart edit after preview invalidates the confirmation.
 */
export const cart = pgTable("cart", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .unique()
    .references(() => user.id, { onDelete: "cascade" }),
  restaurantId: text("restaurant_id").references(() => restaurant.id),
  version: integer("version").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const cartItem = pgTable(
  "cart_item",
  {
    cartId: text("cart_id")
      .notNull()
      .references(() => cart.id, { onDelete: "cascade" }),
    dishId: text("dish_id")
      .notNull()
      .references(() => dish.id),
    quantity: integer("quantity").notNull(),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.cartId, t.dishId] })],
);

/* ------------------------------------------------------------------ */
/* Preview / confirmation                                              */
/* ------------------------------------------------------------------ */

/**
 * A preview is a server-side snapshot of exactly what will be ordered.
 * Its id IS the confirmation id. place_order succeeds only if:
 *   - it belongs to the calling user,
 *   - it is not expired and not consumed,
 *   - the cart's current version + content hash still match,
 *   - and (if total > high-value threshold) the high-value step was completed.
 * Consumption is a single conditional UPDATE, so two concurrent place_order calls
 * cannot both succeed.
 */
export const orderPreview = pgTable(
  "order_preview",
  {
    id: text("id").primaryKey(), // confirmation id
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    cartId: text("cart_id")
      .notNull()
      .references(() => cart.id, { onDelete: "cascade" }),
    cartVersion: integer("cart_version").notNull(),
    cartHash: text("cart_hash").notNull(),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurant.id),
    snapshot: jsonb("snapshot").notNull(), // items, prices, fees, ETA, address — what the user saw
    total: integer("total").notNull(),
    requiredConfirmations: text("required_confirmations").array().notNull().default([]),
    ackRequestedAt: timestamp("ack_requested_at", { withTimezone: true }),
    confirmationsSatisfiedAt: timestamp("confirmations_satisfied_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("order_preview_user_idx").on(t.userId)],
);

/* ------------------------------------------------------------------ */
/* Orders                                                              */
/* ------------------------------------------------------------------ */

export const order = pgTable(
  "order",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurant.id),
    /** Unique: one preview can produce at most one order (second line of defence). */
    confirmationId: text("confirmation_id")
      .notNull()
      .unique()
      .references(() => orderPreview.id),
    items: jsonb("items").notNull(),
    subtotal: integer("subtotal").notNull(),
    deliveryFee: integer("delivery_fee").notNull(),
    total: integer("total").notNull(),
    addressLine: text("address_line").notNull(),
    lat: doublePrecision("lat").notNull(),
    lng: doublePrecision("lng").notNull(),
    etaMinutes: integer("eta_minutes").notNull(),
    placedAt: timestamp("placed_at", { withTimezone: true }).notNull().defaultNow(),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancelReason: text("cancel_reason"),
    statusOverride: text("status_override"),
  },
  (t) => [index("order_user_idx").on(t.userId)],
);

export const throttle = pgTable("throttle", {
  key: text("key").primaryKey(),
  window: integer("window").notNull(),
  hits: integer("hits").notNull(),
});

// Transient reply mailbox for Streamable HTTP clients on separate workers.
export const mcpPrompt = pgTable("mcp_prompt", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  sessionId: text("session_id").notNull(),
  accepted: boolean("accepted"),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

// A single outstanding approval per user. Browser history never grants authority.
export const genieState = pgTable("genie_state", {
 userId: text("user_id").primaryKey().references(()=>user.id,{onDelete:"cascade"}),
 state: jsonb("state").notNull(),
 revision: text("revision").notNull(),
});
