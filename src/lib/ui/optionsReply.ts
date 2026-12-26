/**
 * Text to show above option cards. A numbered line is hidden only when it
 * says nothing beyond one card's own facts (dish, restaurant, price, time),
 * and a line is hidden as a heading only when it is exactly a card's
 * restaurant name. Anything else, such as an allergen warning or a refusal,
 * stays visible even inside a numbered line. The full reply is kept elsewhere
 * for Read aloud and history.
 */
export type CardFacts = { name: string; restaurant: { name: string } };

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function onlyCardFacts(line: string, card: CardFacts) {
  if (!line.toLowerCase().includes(card.name.toLowerCase())) return false;
  const rest = line
    .replace(new RegExp(escape(card.name), "i"), " ")
    .replace(new RegExp(escape(card.restaurant.name), "i"), " ")
    .replace(/^\s*\d+[.)]\s*/, " ")
    .replace(/₹\s*[\d,]+(?:\.\d+)?/g, " ")
    .replace(/~?\s*\d+\s*(?:min|mins|minutes)\b/gi, " ")
    .replace(/\b(?:at|from|by)\b/gi, " ")
    .replace(/[\s·•\-–—,|:()]+/g, "");
  return rest === "";
}

export function visibleReply(reply: string, cards: CardFacts[]) {
  if (!cards.length) return reply;
  return reply
    .split("\n")
    .filter((line) => {
      const t = line.trim();
      if (cards.some((c) => t === c.restaurant.name)) return false;
      if (/^\d+[.)]\s/.test(t)) return !cards.some((c) => onlyCardFacts(t, c));
      return true;
    })
    .join("\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

/** The same allergen keys as the database (src/db/schema.ts allergenValues). */
const ALLERGENS = [
  "dairy",
  "gluten",
  "soy",
  "peanut",
  "tree_nut",
  "egg",
  "shellfish",
] as const;
// Only the allergen names themselves: ingredient words such as "paneer"
// appear in ordinary dish names and would make every reply look like a warning.
const words: Record<(typeof ALLERGENS)[number], RegExp> = {
  dairy: /\bdairy\b/i,
  gluten: /\bgluten\b/i,
  soy: /\bsoy\b/i,
  peanut: /\bpeanuts?\b/i,
  tree_nut: /\btree[- ]?nuts?\b/i,
  egg: /\beggs?\b/i,
  shellfish: /\bshellfish\b/i,
};

export type BlockFacts = {
  status?: string;
  allergens?: string[];
  dish?: string;
};

/**
 * Text to show under safety cards. If the cards already say everything the
 * reply warns about, hide it so the refusal isn't repeated. If the reply
 * mentions any other allergen, the diet, a budget or a closed restaurant
 * that no card covers, show it in full: a warning must never be hidden.
 */
export function replyUnderBlocks(reply: string, blocks: BlockFacts[]) {
  if (!blocks.length) return reply;
  const covered = new Set(blocks.flatMap((b) => b.allergens ?? []));
  const has = (status: string) => blocks.some((b) => b.status === status);
  // A blocked dish's own name ("Egg Fried Rice") is not a second warning.
  const text = blocks.reduce(
    (t, b) => (b.dish ? t.replace(new RegExp(escape(b.dish), "gi"), " ") : t),
    reply,
  );
  const extra =
    ALLERGENS.some((a) => !covered.has(a) && words[a].test(text)) ||
    (!has("DIET_CONFLICT") &&
      /\bnon[- ]?veg|\bjain\b|\bdiet\b|\bvegetarian\b/i.test(text)) ||
    (!has("BUDGET_EXCEEDED") && /\bbudget\b|\blimit\b/i.test(text)) ||
    (!has("RESTAURANT_CLOSED") && /\bclosed\b|not taking orders/i.test(text));
  return extra ? reply : "";
}
