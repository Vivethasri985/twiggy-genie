/**
 * Group orders: "Group order for 3: Riya is Jain, Arjun no dairy, I eat
 * anything, ₹600 total". Parsing and planning are pure; turn.ts makes the
 * real tool calls (one search, then get_menu per kitchen per person with
 * that person's diet and allergens, so the server filters each list), and
 * adds the plan to the tray only when the user asks.
 */
export type Diet = "jain" | "veg" | "eggetarian" | "nonveg";
export type Member = {
  name: string;
  diet?: Diet;
  avoid: string[];
  spice?: "mild" | "spicy";
  /** Said "vegan": stored as vegetarian with no dairy and no egg. */
  vegan?: boolean;
};
export type GroupRequest = {
  size: number;
  members: Member[];
  budget?: number;
  minutes?: number;
};
export type MenuDish = {
  id: string;
  name: string;
  price: number;
  rating: number;
  spice_level: number;
  veg_type: string;
  jain_friendly: boolean;
  allergens: string[];
  eta_minutes: number;
};
export type Kitchen = {
  restaurant: { id: string; name: string; rating: number };
  /** Eligible dishes for each member, in member order (server-filtered). */
  menus: MenuDish[][];
};
export type Seat = { member: Member; dish: MenuDish; reasons: string[] };
export type Plan = {
  restaurant: Kitchen["restaurant"];
  seats: Seat[];
  total: number;
  eta_minutes: number;
};

const words: Record<string, number> = {
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
};
const allergenWords: [RegExp, string][] = [
  [/\b(?:dairy|milk|lactose|paneer|ghee)\b/, "dairy"],
  [/\b(?:gluten|wheat)\b/, "gluten"],
  [/\bsoy(?:a)?\b/, "soy"],
  [/\b(?:peanuts?|groundnuts?)\b/, "peanut"],
  [/\b(?:tree[- ]?nuts?|nuts|cashews?|almonds?)\b/, "tree_nut"],
  [/\beggs?\b/, "egg"],
  [/\b(?:shellfish|prawns?|shrimps?|crabs?)\b/, "shellfish"],
];
const allergenLabel: Record<string, string> = {
  dairy: "Dairy",
  gluten: "Gluten",
  soy: "Soy",
  peanut: "Peanut",
  tree_nut: "Tree nut",
  egg: "Egg",
  shellfish: "Shellfish",
};

const rank: Diet[] = ["nonveg", "eggetarian", "veg", "jain"];
const stricter = (a?: Diet, b?: Diet) =>
  !a ? b : !b ? a : rank.indexOf(a) >= rank.indexOf(b) ? a : b;

/** Returns null unless the text explicitly asks for a group order. */
export function parseGroup(text: string): GroupRequest | null {
  const m =
    /^(?:please )?(?:plan |make |create |start )?(?:a |an )?(group order|group meal|table) for (\d+|two|three|four|five|six)(?!\s*(?:am|pm|a\.m|p\.m|o'?clock|:\d|tomorrow|today|tonight|at\b))(?: people| of us| friends)?\b\s*(.*)$/i.exec(
      text.trim(),
    );
  if (!m) return null;
  const size = words[m[2].toLowerCase()] ?? Number(m[2]);
  if (!Number.isInteger(size) || size < 2 || size > 6) return null;
  // "₹1,200" and "1,200 total" are twelve hundred, not 200.
  let rest = m[3].toLowerCase().replace(/(\d),(?=\d{2,3}\b)/g, "$1");
  // "Table for 4" alone reads like a booking; plan only with details given.
  if (m[1].toLowerCase() === "table" && !/[a-z]{2}/.test(rest)) return null;
  // Time first, so "within 30 minutes" is never read as a ₹30 budget.
  const time =
    /(?:in|within|under|by)\s*(\d{1,3})\s*(?:min|mins|minutes)\b/.exec(rest);
  const minutes = time ? Number(time[1]) : undefined;
  if (time) rest = rest.replace(time[0], " ");
  const money =
    /(?:₹|rs\.?\s*|inr\s*)?(\d{2,5})\s*(?:₹|rs|rupees)?\s*(?:total|in total|budget|max|altogether)\b|(?:under|within|budget(?: of)?|max|total(?: of)?)\s*[:=]?\s*(?:₹|rs\.?\s*)?(\d{2,5})(?!\s*(?:min|mins|minutes)\b)/.exec(
      rest,
    );
  const budget = money ? Number(money[1] ?? money[2]) : undefined;
  if (money) rest = rest.replace(money[0], " ");
  // Text before a colon ("for 3 vegetarians: ...") and "all/everyone ..."
  // phrases apply to every person.
  let shared = "";
  const colon = rest.indexOf(":");
  if (colon >= 0) {
    shared = rest.slice(0, colon);
    rest = rest.slice(colon + 1);
  }
  // Split people on commas, semicolons, "+" and an "and" that starts a new
  // person ("and Kabir", "and I"), not "vegetarian and spicy".
  const segments = rest
    .split(
      /\s*(?:[;,+]|\band\b(?=\s+(?:i\b|me\b|my\b|[a-z]+\s+(?:is|eats?|wants?|likes?|has|no|can't|cannot|avoids?|allergic|prefers?)\b)))\s*/,
    )
    .map((x) => x.replace(/^[\s:,.\-–—]+|[\s.]+$/g, "").trim())
    .filter((x) => /[a-z]/.test(x));
  // A clause with no name ("no gluten" in "Riya no dairy, no gluten, Arun
  // is Jain") belongs to the person before it.
  const clause =
    /^(?:no|not|without|also|plus|and|but|allergic|allergy|avoids?|can't|cannot|veg|vegetarian|jain|eggetarian|non[- ]?veg|spicy|mild|less|extra|nut|nuts|dairy|gluten|soy|egg|eggs|peanuts?|shellfish)\b/;
  for (let i = segments.length - 1; i > 0; i--)
    if (clause.test(segments[i])) {
      segments[i - 1] += " " + segments[i];
      segments.splice(i, 1);
    }
  const everyone =
    /^(?:all|both|everyone|everybody|all of us|both of us|we(?:'re| are)?)\b/;
  for (const x of segments.filter((x) => everyone.test(x))) shared += " " + x;
  const common = member(shared);
  const members = segments
    .filter((x) => !everyone.test(x))
    .slice(0, size)
    .map(member);
  for (let i = members.length; i < size; i++)
    members.push({ name: "Guest " + (i + 1), avoid: [] });
  for (const x of members) {
    x.diet = stricter(x.diet, common.diet);
    x.avoid = [...new Set([...x.avoid, ...common.avoid])];
    x.spice ??= common.spice;
    if (common.vegan) x.vegan = true;
  }
  return { size, members, budget, minutes };
}

function member(segment: string): Member {
  const self = /^(?:i|i'm|i am|me|myself)\b/.test(segment);
  const named = /^([a-z][a-z.'-]{1,20})\b/.exec(segment)?.[1];
  const stop =
    /^(?:no|one|someone|somebody|veg|vegetarian|vegetarians|jain|non|nonveg|eggetarian|spicy|mild|anything|everything|guest|allergic|avoid|avoids|all|both|everyone|vegan)$/;
  const name = self
    ? "You"
    : named && !stop.test(named)
      ? named[0].toUpperCase() + named.slice(1)
      : "Guest";
  const s = segment;
  // "no chicken" or "vegetarian, no chicken" is not a non-veg request.
  const meat =
    /(?<!\b(?:no|not|without|avoid|avoids|hates?|skip)\s)\b(?:chicken|meat|mutton|fish|prawns?)\b/;
  const diet: Diet | undefined = /\bjain\b/.test(s)
    ? "jain"
    : /\bveg(?:etarians?)?\b(?<!non[- ]?veg)|\bpure veg/.test(s) &&
        !/\bnon[- ]?veg/.test(s)
      ? "veg"
      : /\beggetarian|\beats? eggs?\b/.test(s)
        ? "eggetarian"
        : /\bnon[- ]?veg|\beats? (?:anything|everything)/.test(s) ||
            meat.test(s)
          ? "nonveg"
          : undefined;
  // Fail safe: any allergen named for a person is excluded ("peanut
  // allergy", "allergies to soy", "Riya dairy"), unless they ask for it
  // ("wants paneer"). Excluding too much is safe; dropping a limit is not.
  const avoid: string[] = [];
  const asksFor =
    /\b(?:wants?|likes?|loves?|craving|prefers?|would like|in the mood for)\b/.test(
      s,
    ) &&
    !/\b(?:no|without|avoid|avoids|allerg\w*|free|intolerant|can't|cannot)\b/.test(
      s,
    );
  if (!asksFor)
    for (const [re, key] of allergenWords) if (re.test(s)) avoid.push(key);
  // Vegan is not in the catalogue; treat it as vegetarian with no dairy
  // and no egg, and say so on the card.
  const vegan = /\bvegan\b/.test(s);
  if (vegan)
    for (const a of ["dairy", "egg"]) if (!avoid.includes(a)) avoid.push(a);
  const spice = /\b(?:mild|not spicy|no spice|less spicy)\b/.test(s)
    ? "mild"
    : /\b(?:spicy|teekha|hot)\b/.test(s)
      ? "spicy"
      : undefined;
  return {
    name,
    diet: vegan ? (diet === "jain" ? "jain" : "veg") : diet,
    avoid,
    spice,
    ...(vegan ? { vegan } : {}),
  };
}

/** What a member asked for, in words ("Jain · no dairy"). */
export function describe(m: Member) {
  if (m.vegan)
    return (
      "Vegan (" +
      [
        m.diet === "jain" ? "Jain" : "veg",
        ...m.avoid.map((a) => "no " + allergenLabel[a].toLowerCase()),
      ].join(" · ") +
      ")"
    );
  const parts = [
    m.diet === "jain"
      ? "Jain"
      : m.diet === "veg"
        ? "Vegetarian"
        : m.diet === "eggetarian"
          ? "Eggetarian"
          : m.diet === "nonveg"
            ? "No additional restrictions"
            : "",
    ...m.avoid.map((a) => "no " + allergenLabel[a].toLowerCase()),
    m.spice ?? "",
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : "No additional restrictions";
}

function reasons(m: Member, d: MenuDish): string[] {
  const out: string[] = [];
  if (m.diet === "jain" && d.jain_friendly) out.push("Jain-friendly");
  else if (m.diet === "veg" && d.veg_type === "veg") out.push("Vegetarian");
  else if (m.diet === "eggetarian" && d.veg_type !== "nonveg")
    out.push(d.veg_type === "egg" ? "Eggetarian" : "Vegetarian");
  for (const a of m.avoid)
    if (!d.allergens.includes(a)) out.push(allergenLabel[a] + " not listed");
  if (m.spice === "spicy" && d.spice_level >= 3) out.push("Spicy");
  if (m.spice === "mild" && d.spice_level <= 2) out.push("Mild");
  return out;
}

const score = (d: MenuDish) => d.rating * 100 - d.price / 4;

/**
 * Seats everyone at one kitchen: each person gets their best eligible
 * dish (different dishes where possible), then the most expensive seats
 * are swapped for cheaper eligible dishes until the total fits the budget.
 * Returns feasible plans, best first.
 */
export function plan(kitchens: Kitchen[], req: GroupRequest): Plan[] {
  const plans: Plan[] = [];
  for (const original of kitchens) {
    // Every seat must arrive within the time asked for.
    const k = req.minutes
      ? {
          ...original,
          menus: original.menus.map((menu) =>
            menu.filter((d) => d.eta_minutes <= req.minutes!),
          ),
        }
      : original;
    if (k.menus.some((menu) => menu.length === 0)) continue;
    const used = new Set<string>();
    const picks = k.menus.map((menu) => {
      const ranked = [...menu].sort((a, b) => score(b) - score(a));
      const pick = ranked.find((d) => !used.has(d.id)) ?? ranked[0];
      used.add(pick.id);
      return pick;
    });
    const total = () => picks.reduce((s, d) => s + d.price, 0);
    if (req.budget !== undefined) {
      // Swap the seat that saves the most per rating point lost, until it fits.
      for (let guard = 0; total() > req.budget && guard < 40; guard++) {
        let best: { i: number; d: MenuDish; gain: number } | null = null;
        k.menus.forEach((menu, i) => {
          for (const d of menu)
            if (d.price < picks[i].price) {
              const gain =
                (picks[i].price - d.price) /
                (1 + Math.max(0, picks[i].rating - d.rating) * 10);
              if (!best || gain > best.gain) best = { i, d, gain };
            }
        });
        if (!best) break;
        const b = best as { i: number; d: MenuDish };
        picks[b.i] = b.d;
      }
      if (total() > req.budget) continue;
    }
    plans.push({
      restaurant: k.restaurant,
      seats: picks.map((d, i) => ({
        member: req.members[i],
        dish: d,
        reasons: reasons(req.members[i], d),
      })),
      total: total(),
      eta_minutes: Math.max(...picks.map((d) => d.eta_minutes)),
    });
  }
  const mean = (p: Plan) =>
    p.seats.reduce((s, x) => s + x.dish.rating, 0) / p.seats.length;
  return plans.sort(
    (a, b) =>
      mean(b) - mean(a) ||
      a.eta_minutes - b.eta_minutes ||
      a.total - b.total ||
      a.restaurant.id.localeCompare(b.restaurant.id),
  );
}

/** Distinct member limits, so people with the same limits share one menu call. */
export function limitsKey(m: Member) {
  return [m.diet ?? "", [...m.avoid].sort().join("+"), m.spice ?? ""].join("|");
}
