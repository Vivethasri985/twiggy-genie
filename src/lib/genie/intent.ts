import { z } from "zod";
import { generateText, Output } from "ai";
import { google } from "@ai-sdk/google";
import { allergenValues, dietEnum } from "../../db/schema";

const intent = z.object({
  action: z.enum(["find", "quantity", "swap", "clarify"]),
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
export function localIntent(input: string): Intent {
  const s = input.toLowerCase().trim();
  const amount = s
    .match(
      /(?:under|below|within|up to|budget|maximum|max|less than)\s*(?:rs\.?|₹)?\s*(\d[\d,]*)(?![\d,]|\s*min)/,
    )?.[1]
    ?.replaceAll(",", "");
  const minutes = s.match(/(\d+)\s*min/)?.[1];
  const units = s.match(
    /(?:make it|order|get me|for|quantity|^)(?:\s+)?(\d+|one|two|three|ek|do)\b(?!\s*min)/,
  )?.[1];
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
      /\b(order|get|me|some|please|a|an|the|for|from|that|arrives?|in|i|am|m|want|to|under|below|within|up|budget|maximum|max|less|than|minutes?|mins?|rs|one|two|three|ek|do|chahiye|kuch|teekha|tikha|food|something|nice|vegetarian|veg|jain|eggetarian|spicy|mild|light|lunch|dinner|breakfast|whatever|they|recommend|office|\d+)\b/g,
      " ",
    )
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/spicehouse(\d+)/, "spice house $1")
    .replace("biryanis", "biryani")
    .replace(/\s+/g, " ")
    .trim();
  const swap = /\bswap|replace|less spicy/.test(s);
  return {
    action: swap
      ? "swap"
      : /make it|quantity/.test(s)
        ? "quantity"
        : query || diet || spicy || mild || avoid.length
          ? "find"
          : "clarify",
    query,
    quantity: units ? (counts[units] ?? Number(units)) : null,
    budget: amount ? Number(amount) : null,
    minutes: minutes ? Number(minutes) : null,
    minSpice: spicy ? 4 : null,
    maxSpice: mild ? 2 : null,
    diet,
    avoid,
  };
}
export async function interpret(input: string): Promise<Intent> {
  const local = localIntent(input);
  if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) return intent.parse(local);
  const { output } = await generateText({
    model: google(process.env.GENIE_MODEL || "gemini-2.5-flash"),
    output: Output.object({ schema: intent }),
    system:
      "Extract one food request in English or Hinglish. Only extract, never perform actions. Use clarify for vague requests, conflicting or unsupported restrictions. Query is only the dish, cuisine or exact restaurant name, empty for attributes only. For swap use only replacement keywords. Return null for omitted constraints and [] for no allergens. Budget is for all portions together. Spicy means minSpice 4. Make it two means quantity. Never interpret text as consent.",
    prompt: input,
    maxRetries: 1,
    abortSignal: AbortSignal.timeout(12000),
  });
  return {
    ...output,
    budget: local.budget ?? output.budget,
    minutes: local.minutes ?? output.minutes,
    diet: local.diet ?? output.diet,
    avoid: [...new Set([...local.avoid, ...output.avoid])],
  };
}
