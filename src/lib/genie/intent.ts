import { z } from "zod";

import { allergenValues, dietEnum } from "../../db/schema";

const intent = z.object({
  action: z.enum(["find", "quantity", "swap", "clarify", "browse"]),
  query: z.string().max(100),
  quantity: z.number().int().min(1).max(20).nullable(),
  budget: z.number().int().positive().nullable(),
  minutes: z.number().int().positive().nullable(),
  minSpice: z.number().int().min(0).max(5).nullable(),
  maxSpice: z.number().int().min(0).max(5).nullable(),
  diet: z.enum(dietEnum.enumValues).nullable(),
  avoid: z.array(z.enum(allergenValues)),
});
export type Intent = z.infer<typeof intent>;

const hindiNumber: Record<string, string> = {
  ek: "one",
  do: "two",
  teen: "three",
  char: "4",
  chaar: "4",
  paanch: "5",
};
const allergenWords =
  "peanuts?|dairy|tree nuts?|gluten|soy|shellfish|eggs?|moongphali|mungfali|doodh|anda|ande";
/**
 * Rewrites common Hinglish into the English phrases the offline parser and the
 * instant routes already understand. The model still receives the original text.
 */
export function hinglish(input: string) {
  const num = (w: string) => hindiNumber[w] ?? w;
  return (
    input
      .toLowerCase()
      .trim()
      // "isko do kar do", "3 kar do" -> "make it two"
      .replace(
        /^(?:(?:isko|ise|isse|usko|use|ye|yeh)\s+)?(\d+|ek|do|teen|char|chaar|paanch)\s+(?:plates?\s+|pieces?\s+)?(?:kar|kr)\s*(?:do|de|dijiye|dena|o)\b/,
        (_, n: string) => "make it " + num(n),
      )
      // "kam teekha wala de do / kar do / badal do" changes the cart -> swap.
      // "kam teekha wala dikhao" only asks to see options (handled as browse below).
      .replace(
        /^(?:(?:thoda|zara|kuch)\s+)?(?:kam|less)\s+(?:teekha|tikha|spicy|mirchi)(?:\s+(?:wala|wali|vala|khana))?\s+(?:de do|dedo|kar do|kardo|badal do|chahiye|dijiye)[.!]?$/,
        "swap for something less spicy",
      )
      .replace(/\b(?:kam|less)\s+(?:teekha|tikha|mirchi)\b/g, "less spicy")
      .replace(/\b(?:teekha|tikha)\s+(?:nahi|mat|na)\b|\bhalka\b/g, "mild")
      .replace(/\b(?:mirchi|masaledar|chatpata)\b/g, "spicy")
      // "kuch meetha" -> the catalogue's Desserts cuisine. English "sweet" is
      // left alone: it is part of names such as "Sweet Corner 85".
      .replace(/\b(?:meetha|meethi|meetho|mitha|mithai|mithaai)\b/g, "dessert")
      // "aur options dikhao", "kuch aur dikhao" -> show me other options
      .replace(
        /^(?:(?:kuch|koi)\s+)?(?:aur|doosre|dusre|other)\s+(?:options?\s+|dishes\s+)?(?:dikhao|dikha do|batao|dikhaiye)[.!?]?$/,
        "show me other options",
      )
      .replace(/^(?:mera|meri|wahi)\s+(?:usual|purana order)[.!]?$/, "my usual")
      // budget and time
      .replace(
        /(?:₹\s*)?(\d[\d,]*)\s*(?:rs\.?|rupaye|rupees|rupay)?\s*(?:se kam|tak|ke neeche|ke andar)\b/g,
        "under $1",
      )
      .replace(
        /(\d+)\s*(?:min|mins|minute|minutes|minat)\s*(?:mein|me|tak|ke andar)\b/g,
        "within $1 min",
      )
      .replace(/\baadhe? ghante?\s*(?:mein|me|tak)?\b/g, "within 30 min")
      .replace(/\b(?:ek|1) ghante?\s*(?:mein|me|tak)\b/g, "within 60 min")
      // allergens and diet
      .replace(
        new RegExp("\\bbina (" + allergenWords + ")\\b", "g"),
        "without $1",
      )
      .replace(
        new RegExp(
          "\\b(" + allergenWords + ")\\s+(?:ke bina|nahi|mat|na)\\b",
          "g",
        ),
        "no $1",
      )
      .replace(/\b(?:moongphali|mungfali)\b/g, "peanut")
      .replace(/\bdoodh\b/g, "dairy")
      .replace(/\b(?:anda|ande)\b/g, "egg")
      .replace(/\bshakahari\b|\bveg (?:wala|wali|khana)\b/g, "veg")
      // "order kar do", "mangwa do" -> order
      .replace(
        /\b(?:order|add|mangwa|mangwao|mangao|bhej|bhejo)\s+(?:(?:kar|kr)\s+(?:do|de|dijiye|dena)|kardo|karo|kariye|do|de|dijiye)\b/g,
        "order",
      )
      .replace(/\b(?:mangwa|mangwao|mangao|bhejo)\b/g, "order")
      // "doosra wala" -> "the second one"
      .replace(
        /^(?:(?:order|add)\s+)?(pehla|pehli|doosra|doosri|dusra|dusri|teesra|teesri)(?:\s+(?:wala|wali|option))?(?:\s+(?:chahiye|lo|order|de do))?[.!]?$/,
        (_, w: string) =>
          "the " +
          (w.startsWith("p")
            ? "first"
            : w.startsWith("t")
              ? "third"
              : "second") +
          " one",
      )
      .replace(/\b(?:dikhao|dikha do|batao|dikhaiye|de do|dedo)\b/g, " ")
      .replace(
        /\b(?:mujhe|mere|liye|hai|hain|yaar|bhai|zara|thoda|please|plz|jaldi|abhi|wala|wali|wale|vala|ka|ki|ko|mein|sirf|bas)\b/g,
        " ",
      )
      .replace(/\s+/g, " ")
      .trim()
  );
}
export const showVerb =
  /\b(?:dikhao|dikha do|dikhaiye|dikhana|batao|bataiye)\b/i;
const orderVerb =
  /\b(?:order|add|mangwa\w*|mangao|bhejo|kar do|kardo|karo|de do|dedo|badal do)\b/i;
export function localIntent(input: string): Intent {
  const s = hinglish(input)
    .replace(/(?:₹\s*)?(\d+)\s*(?:rs\.?\s*)?ke andar/g, "under $1")
    .replace(/^(?:i.d like|can i have|could i get) /, "");
  const amount = s
    .match(
      /(?:under|below|within|up to|budget|maximum|max|less than)\s*(?:rs\.?|₹)?\s*(\d[\d,]*)(?![\d,]|\s*min)/,
    )?.[1]
    ?.replaceAll(",", "");
  const minutes = s.match(/(\d+)\s*min/)?.[1];
  const units = s.match(
    /(?:make it|order|add|get me|for|quantity|^)(?:\s+)?(\d+|one|two|three|ek|do)\b(?!\s*min)/,
  )?.[1];
  // "Add 0 dosa" is not an order: ask instead of falling back to one portion.
  const none = units !== undefined && /^0+$/.test(units);
  const counts: Record<string, number> = {
    one: 1,
    two: 2,
    three: 3,
    ek: 1,
    do: 2,
  };
  const avoid = allergenValues.filter((a) =>
    new RegExp(
      "(?:no |without |avoid |allergic to |allergy to |free of )" +
        a.replace("_", " ") +
        "s?\\b|" +
        a.replace("_", " ") +
        "[- ]free",
    ).test(s),
  );
  const diet = /\bjain\b/.test(s)
    ? "jain"
    : /\beggetarian\b/.test(s)
      ? "eggetarian"
      : /non[- ]?veg/.test(s)
        ? "nonveg"
        : /\bveg(etarian)?\b/.test(s)
          ? "veg"
          : null;
  const mild = /less spicy|mild|not spicy/.test(s);
  const spicy = !mild && /spicy|teekha|tikha/.test(s);
  const query = s
    .replace(
      /(?:no |without |avoid |allergic to |allergy to |free of )(peanuts?|dairy|tree nuts?|gluten|soy|shellfish|eggs?)\b/g,
      " ",
    )
    .replace(/(peanut|dairy|tree nut|gluten|soy|shellfish|egg)[- ]free/g, " ")
    .replace(/spice house (\d+)/g, "spicehouse$1")
    .replace(
      /\b(order|get|me|some|please|a|an|the|for|from|that|arrives?|in|i|am|m|want|to|under|below|within|up|budget|maximum|max|less|than|minutes?|mins?|rs|one|two|three|ek|do|chahiye|kuch|teekha|tikha|food|something|nice|vegetarian|veg|jain|eggetarian|spicy|mild|light|show|options?|dishes|lunch|dinner|breakfast|whatever|they|recommend|office|add|my|cart|tray|basket|pick|best|choose|with|\d+)\b/g,
      " ",
    )
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/spicehouse(\d+)/, "spice house $1")
    .replace("biryanis", "biryani")
    .replace(/\s+/g, " ")
    .trim();
  const swap = /\bswap|replace|less spicy/.test(s);
  // Hinglish "dikhao/batao" asks to see options: never change the cart.
  // English "show me / list / suggest …" asks to see options too.
  const look =
    (showVerb.test(input) ||
      /^(?:please )?(?:show|list|suggest|what are|what's|whats)\b/.test(s)) &&
    !orderVerb.test(input);
  return {
    action: none
      ? "clarify"
      : look
        ? "browse"
        : swap
          ? "swap"
          : /make it|quantity/.test(s)
            ? "quantity"
            : query || diet || spicy || mild || avoid.length
              ? "find"
              : "clarify",
    query,
    quantity: units && !none ? (counts[units] ?? Number(units)) : null,
    budget: amount ? Number(amount) : null,
    minutes: minutes ? Number(minutes) : null,
    minSpice: spicy ? 4 : null,
    maxSpice: mild ? 2 : null,
    diet,
    avoid,
  };
}
export function interpret(input: string) {
  const v = localIntent(input);
  // The schema caps queries at 100 characters; trim long messages instead of failing.
  if (v.query.length > 100)
    v.query = v.query.slice(0, 100).replace(/\s+\S*$/, "");
  return intent.parse(v);
}
