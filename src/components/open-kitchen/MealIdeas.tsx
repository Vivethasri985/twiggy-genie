import { useEffect, useState } from "react";
import type { Restrictions } from "@/lib/genie/events";

/** Meal windows in Indian Standard Time, with dish words the catalogue really uses. */
const MEALS = [
  {
    from: 5 * 60,
    to: 11 * 60,
    label: "Breakfast",
    greet: "Good morning",
    words: ["dosa", "idli", "upma", "paratha", "vada"],
  },
  {
    from: 11 * 60,
    to: 16 * 60,
    label: "Lunch",
    greet: "Good afternoon",
    words: ["thali", "biryani", "dal", "rice", "paneer"],
  },
  {
    from: 16 * 60,
    to: 19 * 60,
    label: "Evening snacks",
    greet: "Good evening",
    words: ["chaat", "vada", "pav", "salad", "paratha"],
  },
  {
    from: 19 * 60,
    to: 22 * 60 + 30,
    label: "Dinner",
    greet: "Good evening",
    words: ["paneer", "biryani", "noodles", "dal", "khichdi"],
  },
  {
    from: 22 * 60 + 30,
    to: 29 * 60,
    label: "Late night",
    greet: "Still hungry?",
    words: ["khichdi", "noodles", "rice", "gulab jamun", "roll"],
  },
];

/** Minutes since midnight in India, whatever the device's own time zone. */
export function istMinutes(now = new Date()) {
  const [h, m] = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  })
    .format(now)
    .split(":")
    .map(Number);
  return h * 60 + m;
}

export function mealAt(minutes: number) {
  const t = minutes < 5 * 60 ? minutes + 24 * 60 : minutes;
  return MEALS.find((m) => t >= m.from && t < m.to) ?? MEALS[0];
}

/**
 * Time-of-day ideas. Each chip is checked against the catalogue with a
 * read-only search under the user's own profile, and sends a browse request
 * ("Show me dosa options") that lists dishes without changing the cart.
 */
export function MealIdeas({
  send,
  limits,
}: {
  send: (text: string) => void;
  /** Session limits (budget, time, spice); the chip's browse applies them too. */
  limits?: Restrictions;
}) {
  const [meal] = useState(() => mealAt(istMinutes()));
  const [ideas, setIdeas] = useState<{ word: string; count: number }[]>();

  // Count only what tapping the chip would list: the same session limits.
  const filters = {
    max_price: limits?.budget ?? undefined,
    max_eta_minutes: limits?.minutes ?? undefined,
    min_spice: limits?.minSpice ?? undefined,
    max_spice: limits?.maxSpice ?? undefined,
  };
  const key = JSON.stringify(filters);
  useEffect(() => {
    let live = true;
    (async () => {
      const found: { word: string; count: number }[] = [];
      for (const word of meal.words) {
        if (found.length === 3) break;
        try {
          const res = await fetch("/api/commerce/search_restaurants", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ query: word, limit: 25, ...filters }),
          });
          if (!res.ok) continue;
          const data = (await res.json()) as {
            results?: { matching_dishes?: { name: string }[] }[];
          };
          // Count restaurants that sell a dish with this word in its own name,
          // not restaurants that merely have it in their name.
          const count =
            data.results?.filter((r) =>
              r.matching_dishes?.some((d) =>
                d.name.toLowerCase().includes(word),
              ),
            ).length ?? 0;
          if (count) found.push({ word, count });
        } catch {
          // No suggestion is better than a wrong one.
        }
      }
      if (live) setIdeas(found);
    })();
    return () => {
      live = false;
    };
    // `key` stands for `filters`, so the check reruns when a limit changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meal, key]);

  if (!ideas?.length) return null;
  return (
    <section className="mealIdeas" aria-label={meal.label + " ideas"}>
      <p>
        {meal.greet} · <strong>{meal.label} ideas</strong> that match your
        profile
      </p>
      <div className="row">
        {ideas.map(({ word, count }) => (
          <button key={word} onClick={() => send(`Show me ${word} options`)}>
            {word[0].toUpperCase() + word.slice(1)}
            <small>
              {count} {count === 1 ? "place" : "places"}
            </small>
          </button>
        ))}
      </div>
    </section>
  );
}
