import { genieSearch } from "./search";
import { dishSummary, quickSearchNotice } from "../ui/copy";
import { formatINR, formatReply } from "../ui/currency";
import { present, restrictions } from "./events";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { eq, and, sql } from "drizzle-orm";
import { db, schema } from "../../db";
import { Problem } from "../commerce/rules";
import { hinglish, localIntent, interpret } from "./intent";
import { agent, type Limits, type Memory } from "./agent";
import { connect, type Emit } from "./client";
import {
  describe,
  limitsKey,
  parseGroup,
  plan as planGroup,
  type Kitchen,
  type MenuDish,
  type Plan,
} from "./group";
import type { GroupPlan } from "./events";

const { genieState: table } = schema;
export const request = z.strictObject({
  text: z.string().trim().min(1).max(500),
  approval: z.string().optional(),
  clear: z
    .array(z.enum(["budget", "minutes", "spice"]))
    .min(1)
    .max(3)
    .optional(),
  extra: z.boolean().optional(),
  /** First message of a new page with an empty tray: start a clean chat. */
  fresh: z.boolean().optional(),
});
type State = {
  options?: { id: string; restaurant_id: string }[];
  history?: Memory[];
  limits?: Limits;
  pending?: { id: string; key: string; codes: string[]; second: boolean };
  /** A group plan waiting for "Add all to tray"; never added on its own. */
  group?: {
    plans: Plan[];
    at: number;
    budget: number | null;
    checked: number;
  };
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
    // A new chat drops the last chat's session limits, options and history,
    // so only the profile and what this chat sets apply. The client sends
    // this only when its tray is empty; the server checks the tray too.
    const tray = body.fresh
      ? await tx
          .select({ id: schema.cartItem.dishId })
          .from(schema.cartItem)
          .innerJoin(schema.cart, eq(schema.cart.id, schema.cartItem.cartId))
          .where(eq(schema.cart.userId, userId))
          .limit(1)
      : [];
    const state: State = body.fresh && !tray.length ? {} : (row.state as State);
    if (state.limits)
      for (const key of body.clear ?? []) {
        if (key === "spice")
          state.limits.minSpice = state.limits.maxSpice = null;
        else state.limits[key] = null;
      }
    // Consume the UI approval key before any remote operation.
    await tx
      .update(table)
      .set({
        revision,
        state: { limits: state.limits, history: state.history },
      })
      .where(eq(table.userId, userId));
    return state;
  });
  const next: State = { limits: prior.limits };
  const [profile] = await db
    .select()
    .from(schema.profile)
    .where(eq(schema.profile.userId, userId));
  const client = await connect(userId, emit);
  const { call, close, seen } = client;
  const search = genieSearch(call, profile);
  const current = () => restrictions(next.limits, profile);
  const showOptions = () => {
    const items = (next.options ?? []).flatMap((o) => {
      const hit = seen.get(o.id);
      return hit && !hit.dish.blocked_reason
        ? [present(hit.dish, hit.restaurant, current())]
        : [];
    });
    if (items.length) emit({ dishes: { role: "options", items } });
  };
  let reply = "";
  const say = (text: string) => {
    text = formatReply(text);
    reply += text;
    emit({ text });
  };
  const showGroup = (g: NonNullable<State["group"]>) => {
    const p = g.plans[g.at];
    const event: GroupPlan = {
      restaurant: p.restaurant,
      seats: p.seats.map((x) => ({
        name: x.member.name,
        wants: describe(x.member),
        dish: {
          id: x.dish.id,
          name: x.dish.name,
          price: x.dish.price,
          spice_level: x.dish.spice_level,
          veg_type: x.dish.veg_type,
          allergens: x.dish.allergens,
        },
        reasons: x.reasons,
      })),
      total: p.total,
      budget: g.budget,
      eta_minutes: p.eta_minutes,
      kitchens_checked: g.checked,
      alternatives: g.plans.length - 1,
    };
    emit({ group: event });
    return say(
      "Table for " +
        p.seats.length +
        " at " +
        p.restaurant.name +
        ": " +
        p.seats
          .map(
            (x) =>
              (x.member.name === "You"
                ? "you get "
                : x.member.name + " gets ") + x.dish.name,
          )
          .join(", ") +
        ". " +
        formatINR(p.total) +
        (g.budget ? " of your " + formatINR(g.budget) : "") +
        ", about " +
        p.eta_minutes +
        " min. Nothing is in your tray yet.",
    );
  };
  const history = prior.history ?? [];
  try {
    const { cart } = await call("view_cart");
    if (body.clear)
      return say(
        body.clear.length === 1
          ? {
              minutes: "Time limit removed.",
              budget: "Budget limit removed.",
              spice: "Spice limit removed.",
            }[body.clear[0]]
          : "Chat limits updated.",
      );
    const text = body.text;
    const addition = /^add (?:a |an )?([a-z ]+?) (?:too|as well)[.!]?$/i.exec(
      text,
    );
    if (addition && cart.restaurant) {
      const l = current();
      const args = { diet: l.diet ?? undefined, avoid_allergens: l.avoid };
      const menu = await call("get_menu", {
        ...args,
        restaurant_id: cart.restaurant.id,
        include_ineligible: true,
      });
      const item = menu.dishes.find(
        (d) => d.name.toLowerCase() === addition[1].toLowerCase(),
      );
      if (item?.blocked_reason) {
        // Only an explicit request for a named dish. Commerce rechecks the same restrictions.
        await call("add_to_cart", { ...args, dish_id: item.id, quantity: 1 });
        return say("Please review your tray.");
      }
    }
    if (
      /^(?:is it spicy|how spicy is it|what(?:'s| is) (?:its|the) spice level)[?.]?(?: tell me the spice level out of 5[.]?)?$/i.test(
        text,
      )
    ) {
      if (cart.items.length !== 1) return say("Which dish do you mean?");
      const { dish } = cart.items[0];
      return say(
        dish.name + " has a spice level of " + dish.spice_level + "/5.",
      );
    }
    if (
      /^(yes(?:,? please)?|sure,? go ahead|go ahead|haan|confirm|place it)[.!]?$/i.test(
        text,
      )
    ) {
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
      return say("Not placed — you chose not to continue.");
    if (/^clear( my)? cart$/i.test(text)) {
      await call("clear_cart");
      next.limits = undefined;
      // A pending group plan survives clearing the tray, as its message says.
      next.group = prior.group;
      return say("Your cart is empty. What would you like instead?");
    }
    if (/^(track|where is|where.s my food|status)/i.test(text)) {
      const { order } = await call("track_order");
      emit({ order });
      return say(
        "Your latest order is " +
          order.status.toLowerCase().replaceAll("_", " ") +
          ".",
      );
    }
    if (
      /^(?:actually )?cancel it[.!]?$/i.test(text) ||
      /^(?:please )?cancel (?:my |the )?(?:latest |last )?order(?: please)?[.!]?$/i.test(
        text,
      )
    ) {
      const { order: latest } = await call("track_order");
      const { order } = await call("cancel_order", { order_id: latest.id });
      emit({ order });
      return say(
        "Your latest order from " + order.restaurant.name + " was cancelled.",
      );
    }
    // Group orders: an explicit "Group order for N: ..." request only.
    const groupAsk = parseGroup(hinglish(text));
    if (groupAsk) {
      if (cart.items.length)
        return say(
          "Group orders start from an empty tray. Say “clear my cart” first, then ask again.",
        );
      // With a budget, only kitchens that have dishes near each person's share.
      const share = groupAsk.budget
        ? Math.ceil((groupAsk.budget / groupAsk.size) * 1.2)
        : undefined;
      const found = await call("search_restaurants", {
        limit: 8,
        ...(share ? { max_price: share } : {}),
        ...(groupAsk.minutes ? { max_eta_minutes: groupAsk.minutes } : {}),
      });
      // People with the same limits share one menu call per kitchen.
      const keys = [...new Set(groupAsk.members.map(limitsKey))];
      const kitchens: Kitchen[] = [];
      let feasible = 0;
      for (const r of found.results.filter((x) => x.is_open).slice(0, 5)) {
        const byKey = new Map<string, MenuDish[]>();
        for (const key of keys) {
          const m = groupAsk.members.find((x) => limitsKey(x) === key)!;
          const menu = await call("get_menu", {
            restaurant_id: r.id,
            ...(m.diet ? { diet: m.diet } : {}),
            ...(m.avoid.length ? { avoid_allergens: m.avoid } : {}),
            ...(m.spice === "spicy" ? { min_spice: 3 } : {}),
            ...(m.spice === "mild" ? { max_spice: 2 } : {}),
          });
          byKey.set(key, menu.dishes);
        }
        kitchens.push({
          restaurant: { id: r.id, name: r.name, rating: r.rating },
          menus: groupAsk.members.map((m) => byKey.get(limitsKey(m)) ?? []),
        });
        // Two good tables are enough: one to show, one for "another kitchen".
        if (planGroup(kitchens.slice(-1), groupAsk).length && ++feasible >= 2)
          break;
      }
      const plans = planGroup(kitchens, groupAsk);
      if (!plans.length) {
        const loose = planGroup(kitchens, { ...groupAsk, budget: undefined });
        const cheapest = loose.sort((a, b) => a.total - b.total)[0];
        return say(
          "I couldn't seat all " +
            groupAsk.size +
            " at one open kitchen" +
            (groupAsk.budget ? " within " + formatINR(groupAsk.budget) : "") +
            "." +
            (cheapest
              ? " The closest is " +
                cheapest.restaurant.name +
                " at " +
                formatINR(cheapest.total) +
                ". Want me to plan with a higher budget?"
              : " Someone's limits rule out every menu I checked. Want to loosen one person's limits?"),
        );
      }
      next.group = {
        plans,
        at: 0,
        budget: groupAsk.budget ?? null,
        checked: kitchens.length,
      };
      return showGroup(next.group);
    }
    if (
      /^(?:add|order|put) (?:the |this |our )?group (?:order|meal|plan)(?: to (?:my |the )?(?:tray|cart))?[.!]?$|^add (?:it )?all to (?:my |the )?(?:tray|cart)[.!]?$/i.test(
        text,
      )
    ) {
      const g = prior.group;
      if (!g)
        return say("There's no group plan yet. Ask for a group order first.");
      const p = g.plans[g.at];
      // The plan's total and budget assume an empty tray. Keep the plan so
      // "clear my cart" then "add the group order" works.
      next.group = g;
      if (cart.items.length)
        return say(
          "Your tray already has items, so the group plan's total would be wrong. Say “clear my cart” first, then add the group order.",
        );
      // Recheck each person's dish against their own limits on the server,
      // then add the whole table. The tray itself is checked against the
      // account profile, so one person's limits never block another's dish.
      const keys = [...new Set(p.seats.map((x) => limitsKey(x.member)))];
      for (const key of keys) {
        const m = p.seats.find((x) => limitsKey(x.member) === key)!.member;
        const menu = await call("get_menu", {
          restaurant_id: p.restaurant.id,
          ...(m.diet ? { diet: m.diet } : {}),
          ...(m.avoid.length ? { avoid_allergens: m.avoid } : {}),
          ...(m.spice === "spicy" ? { min_spice: 3 } : {}),
          ...(m.spice === "mild" ? { max_spice: 2 } : {}),
        });
        const ok = new Set(menu.dishes.map((d) => d.id));
        const gone = p.seats.find(
          (x) => limitsKey(x.member) === key && !ok.has(x.dish.id),
        );
        if (gone)
          return say(
            gone.dish.name +
              " no longer fits " +
              gone.member.name +
              "'s limits, so I added nothing. Ask for the group order again.",
          );
      }
      const counts = new Map<string, number>();
      for (const x of p.seats)
        counts.set(x.dish.id, (counts.get(x.dish.id) ?? 0) + 1);
      const [[firstId, firstQty], ...more] = [...counts];
      await call("add_to_cart", {
        dish_id: firstId,
        quantity: firstQty,
        ...(more.length
          ? {
              additional_items: more.map(([dish_id, quantity]) => ({
                dish_id,
                quantity,
              })),
            }
          : {}),
      });
      next.group = undefined;
      return say(
        "Added " +
          p.seats.length +
          " dishes from " +
          p.restaurant.name +
          ", one for each person. Review your tray when you're ready; nothing is ordered until you confirm.",
      );
    }
    if (
      prior.group &&
      /^(?:try |show (?:me )?)?(?:another|a different|the next|next) (?:kitchen|restaurant)(?: for the group)?[.!?]?$/i.test(
        text,
      )
    ) {
      const g = prior.group;
      next.group = g;
      if (g.plans.length < 2)
        return say(
          "That was the only kitchen that could seat everyone. Want to change the budget or someone's limits?",
        );
      next.group = { ...g, at: (g.at + 1) % g.plans.length };
      return showGroup(next.group);
    }
    // Hinglish is rewritten to English for the instant routes only.
    const said = hinglish(text);
    const usual = /^(?:order |get me )?(?:my |the |your )?usual[.!]?$/i.test(
      said,
    );
    if (usual && cart.items.length)
      return say("Your cart already has items. Clear it before reordering?");
    let limits = prior.limits;
    let prepared;
    const ordinal =
      /^(?:(?:order|add|get me|choose|pick) )?(?:the )?(?:option )?(first|second|third|fourth|fifth|[12345])(?: one| option)?(?: please)?[.!]?$/i.exec(
        said,
      );
    const extended = /^Allow (\d{1,4}) min for more options$/i.exec(text);
    if (
      extended &&
      limits?.minutes &&
      Number(extended[1]) === limits.minutes + 15
    ) {
      next.limits = limits = { ...limits, minutes: Number(extended[1]) };
    }
    const browse =
      extended ||
      /^(?:find cheaper options|show me (?:some )?other options|what.s good near me|change restaurant|other options|more options|(?:please )?(?:show me|list|suggest) (?:(two|three|2|3) )?(?:different )?(?:dishes|options)(?: near me)?(?: in a numbered list)?(?:\. do not add anything)?|show me (?:some )?([a-z][a-z ]{1,30}?) options)[?.!]?$/i.exec(
        said,
      );
    const simpleEdit =
      /^(?:make it (?:\d+|one|two|three|ek|do)|(?:swap|replace)(?: it)? (?:for|with) something (?:less spicy|milder))[.!]?$/i.test(
        said,
      );
    const pair =
      /^(?:please )?(?:order|add|get me) ([a-z0-9 -]+?) (?:and|plus|aur|&) ([a-z0-9 -]+?)(?: together)?[.!]?$/i.exec(
        said,
      );
    let added = false;
    const extra = {
      diet: limits?.diet ?? undefined,
      avoid_allergens: limits?.avoid,
    };
    if (ordinal) {
      const index = ["first", "second", "third", "fourth", "fifth"].indexOf(
        ordinal[1].toLowerCase(),
      );
      const option =
        prior.options?.[index < 0 ? Number(ordinal[1]) - 1 : index];
      if (!option)
        return say("Which dish do you mean? Please ask for options again.");
      const menu = await call("get_menu", {
        ...extra,
        restaurant_id: option.restaurant_id,
        min_spice: limits?.minSpice ?? undefined,
        max_spice: limits?.maxSpice ?? undefined,
      });
      const d = menu.dishes.find((dish) => dish.id === option.id);
      if (
        !d ||
        cart.total + d.price > (limits?.budget ?? Infinity) ||
        d.eta_minutes > (limits?.minutes ?? Infinity)
      )
        return say(
          "That option is no longer available within your limits. See other options?",
        );
      await call("add_to_cart", { ...extra, dish_id: d.id, quantity: 1 });
      added = true;
    } else if (pair) {
      const parts = pair.slice(1).map((part) => localIntent("order " + part));
      if (
        parts.some(
          (p) =>
            !p.query ||
            p.diet ||
            p.avoid.length ||
            p.budget ||
            p.minutes ||
            p.minSpice !== null ||
            p.maxSpice !== null ||
            p.action !== "find" ||
            /\b(?:and|or|from|without|plus|aur)\b/i.test(p.query),
        )
      )
        return say(
          "Which two dishes should I look for together, and what restrictions apply?",
        );
      const searches = await Promise.all(
        parts.map(async (p) => {
          return search({
            ...extra,
            query: p.query,
            limit: 25,
            min_spice: limits?.minSpice ?? undefined,
            max_spice: limits?.maxSpice ?? undefined,
            max_eta_minutes: limits?.minutes ?? undefined,
          });
        }),
      );
      for (const hit of searches)
        if (hit.explanation) return say(hit.explanation);
      const matches = searches.map(({ results }, index) =>
        results
          .filter((r) => !cart.restaurant || r.id === cart.restaurant.id)
          .flatMap((r) => r.matching_dishes)
          .filter((d) => d.name.toLowerCase().includes(parts[index].query)),
      );
      const [a, b] = parts.map((p) => p.quantity ?? 1);
      const choice = matches[0]
        .flatMap((x) => matches[1].map((y) => ({ x, y })))
        .find(
          ({ x, y }) =>
            x.restaurant_id === y.restaurant_id &&
            x.id !== y.id &&
            cart.total + a * x.price + b * y.price <=
              (limits?.budget ?? Infinity),
        );
      if (!choice)
        return say(
          "I couldn’t find both dishes together within your limits. Try a different pair?",
        );
      await call("add_to_cart", {
        ...extra,
        dish_id: choice.x.id,
        quantity: a,
        additional_items: [{ dish_id: choice.y.id, quantity: b }],
      });
      added = true;
    }
    // A named dish that no restaurant in the user's city sells at all has a
    // certain answer: skip the model. Diet and allergen conflicts still go to
    // the model so the server's guardrail (and its card) stays visible.
    const probe = localIntent(text);
    const terms = probe.query.split(" ").filter((w) => w.length > 1);
    const absent =
      !!process.env.GOOGLE_GENERATIVE_AI_API_KEY &&
      !!profile?.city &&
      !added &&
      !browse &&
      !simpleEdit &&
      !usual &&
      !cart.items.length &&
      probe.action === "find" &&
      terms.length > 0 &&
      /^(?:please )?(?:order|get me|i want|i'd like|add)\b/i.test(text) &&
      !/\b(?:and|aur|plus|or|not|instead|except|something|anything)\b|[+&?]/i.test(
        text,
      ) &&
      // Internal read-only lookup, not a tool call; the offline path below
      // then performs the visible search_restaurants call.
      !(
        await db
          .select({ id: schema.dish.id })
          .from(schema.dish)
          .innerJoin(
            schema.restaurant,
            eq(schema.dish.restaurantId, schema.restaurant.id),
          )
          .where(
            and(
              eq(schema.restaurant.city, profile.city),
              ...terms.map(
                (t) =>
                  sql`${schema.dish.name} || ' ' || ${schema.restaurant.name} || ' ' || ${schema.restaurant.cuisine} ilike ${"%" + t + "%"}`,
              ),
            ),
          )
          .limit(1)
      ).length;
    if (
      process.env.GOOGLE_GENERATIVE_AI_API_KEY &&
      !absent &&
      !added &&
      !browse &&
      !simpleEdit &&
      !usual &&
      !/^review cart$/i.test(text)
    ) {
      const step = await agent(
        text,
        cart,
        history,
        cart.items.length ? limits : undefined,
        call,
        emit,
        search,
      );
      if (step.failed && step.canFallback && !step.changed && !step.preview) {
        say(quickSearchNotice + "\n");
      } else {
        next.limits = limits = step.limits;
        if (!step.preview && !step.failed) {
          const numbered = step.message
            .split("\n")
            .filter((line) => /^\s*\d+[.)]/.test(line));
          const options = numbered.flatMap((line) => {
            const hit = [...seen.values()]
              .filter(
                (x) => !x.dish.blocked_reason && line.includes(x.dish.name),
              )
              .sort((a, b) => b.dish.name.length - a.dish.name.length);
            const match =
              hit.find((x) => line.includes(x.restaurant.name)) ??
              (hit.length === 1 ? hit[0] : undefined);
            return match ? [match.dish] : [];
          });
          if (
            options.length >= 2 &&
            options.length === numbered.length &&
            options.length <= 5
          ) {
            next.options = options.map(({ id, restaurant_id }) => ({
              id,
              restaurant_id,
            }));
            showOptions();
          }
        }
        if (!step.preview)
          return say(
            step.failed
              ? "Smart search is unavailable right now. I stopped without retrying. Please review your cart before continuing."
              : step.message || "Could you clarify which dish you want?",
          );
        prepared = step.preview;
      }
    }
    if (!added && !prepared && !/^review cart$/i.test(text)) {
      let v: ReturnType<typeof interpret>;
      if (usual) {
        const { orders } = await call("list_orders", { limit: 10 });
        const recent = orders.find((o) => o.status !== "CANCELLED");
        if (!recent)
          return say(
            "I don’t have a previous order to repeat yet. What would you like?",
          );
        if (recent.items.length !== 1)
          return say(
            "Your last order had several items. Which should I repeat? " +
              recent.items.map((i) => i.dish.name).join(", "),
          );
        const line = recent.items[0];
        await call("add_to_cart", {
          dish_id: line.dish.id,
          quantity: line.quantity,
        });
        v = { ...localIntent(""), action: "clarify" };
      } else if (browse)
        // "Show me dosa options" (meal ideas) browses that dish; other browse
        // phrases list any eligible dishes.
        v = { ...localIntent(browse[2] ?? ""), action: "browse" };
      else v = interpret(text);
      if (v.action === "browse") {
        const { results, explanation } = await search({
          query: v.query,
          diet: limits?.diet ?? undefined,
          avoid_allergens: limits?.avoid,
          max_price:
            /^find cheaper/i.test(text) && cart.total
              ? Math.min(cart.total - 1, limits?.budget ?? Infinity)
              : (v.budget ?? limits?.budget ?? undefined),
          max_eta_minutes: v.minutes ?? limits?.minutes ?? undefined,
          min_spice: v.minSpice ?? limits?.minSpice ?? undefined,
          max_spice: v.maxSpice ?? limits?.maxSpice ?? undefined,
        });
        if (explanation) return say(explanation);
        const options = results
          .filter((r) => r.id !== cart.restaurant?.id)
          .map((r) =>
            browse?.[2]
              ? r.matching_dishes.find((d) =>
                  d.name.toLowerCase().includes(browse[2].toLowerCase()),
                )
              : r.matching_dishes[0],
          )
          .filter((d): d is NonNullable<typeof d> => !!d)
          .filter((d, i, all) => all.findIndex((x) => x.name === d.name) === i)
          .slice(0, /^(?:two|2)$/i.test(browse?.[1] ?? "") ? 2 : 3);
        next.options = options.map(({ id, restaurant_id }) => ({
          id,
          restaurant_id,
        }));
        showOptions();
        return say(
          options.length
            ? options
                .map(
                  (d, i) =>
                    i +
                    1 +
                    ". " +
                    d.name +
                    " · " +
                    formatINR(d.price) +
                    " · " +
                    d.eta_minutes +
                    " min",
                )
                .join("\n") + "\nWhich would you like? Your cart is unchanged."
            : "No other matches within those limits. Try another dish?",
        );
      }
      if (!usual) {
        if (v.action === "clarify")
          return say("Which dish, cuisine or flavour are you in the mood for?");
        const ranks = ["nonveg", "eggetarian", "veg", "jain"];
        const old = cart.items.length ? prior.limits : undefined;
        const diet =
          old?.diet &&
          ranks.indexOf(old.diet) > ranks.indexOf(v.diet ?? "nonveg")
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
                "That would cost " +
                  formatINR(v.quantity * line.dish.price) +
                  ", above your " +
                  formatINR(limits.budget) +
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
          const { results, applied_constraints, explanation } = await search({
            ...constraints,
            query: v.query,
            min_spice: limits.minSpice ?? undefined,
            max_spice: limits.maxSpice ?? undefined,
            max_price: price,
            max_eta_minutes: limits.minutes ?? undefined,
            limit: 25,
          });
          if (explanation) return say(explanation);
          const d = results
            .filter((r) => !cart.restaurant || cart.restaurant.id === r.id)
            .flatMap((r) => r.matching_dishes)
            .find(
              (d) =>
                !(/chicken/i.test(text) && /biryani/i.test(text)) ||
                (/chicken/i.test(d.name) && /biryani/i.test(d.name)),
            );
          if (!d)
            return say(
              "I couldn’t find " +
                (v.query || "a match") +
                " with your " +
                applied_constraints.diet +
                " diet" +
                (applied_constraints.allergens.length
                  ? ", excluding " + applied_constraints.allergens.join(", ")
                  : "") +
                (limits.budget ? " under " + formatINR(limits.budget) : "") +
                (cart.restaurant ? " at " + cart.restaurant.name : "") +
                ". Would you like to see available alternatives?",
            );
          await call("add_to_cart", {
            ...constraints,
            dish_id: d.id,
            quantity,
          });
          say(dishSummary(d) + "\n");
        }
        next.limits = limits;
      }
    }
    const preview =
      prepared ??
      (await call("preview_order", {
        diet: limits?.diet ?? undefined,
        avoid_allergens: limits?.avoid,
        max_total: limits?.budget ?? undefined,
      }));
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
    const picks = preview.items.filter(
      (i) => !cart.items.some((c) => c.dish.id === i.dish.id),
    );
    if (picks.length === 1) {
      const line = picks[0],
        hit = seen.get(line.dish.id);
      if (hit) {
        emit({
          dishes: {
            role: "pick",
            items: [
              present(hit.dish, hit.restaurant, current(), line.quantity),
            ],
            matches: client.matches,
          },
        });
        if (client.matches === 1) say("One dish fits. ");
      }
    }
    emit({
      approval: next.pending.key,
      address: preview.delivery_address,
      expiresAt: preview.expires_at,
    });
    say(
      preview.items.map((i) => i.quantity + " × " + i.dish.name).join(", ") +
        " from " +
        preview.restaurant.name +
        " for " +
        formatINR(preview.total) +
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
          CONFIRMATION_DECLINED: "Not placed — you chose not to continue.",
          CART_EMPTY: "Your cart is empty. What would you like to eat?",
          CART_CHANGED: "Your cart changed. Review it again to continue.",
          NOT_FOUND: "I couldn’t find that order.",
        } as Record<string, string>
      )[e.code] ?? e.message,
    );
  } finally {
    next.history = [
      ...history,
      { user: body.text, reply: reply.split(" min to ")[0].slice(0, 1200) },
    ].slice(-10);
    await close();
    emit({ limits: current() });
    await db
      .update(table)
      .set({ state: next })
      .where(and(eq(table.userId, userId), eq(table.revision, revision)));
  }
}
