import { dishSummary } from "@/lib/ui/copy";
import { formatINR } from "@/lib/ui/currency";
import { Clock3 } from "lucide-react";
import type { DishCard, Restrictions } from "@/lib/genie/events";
import { FoodPhoto } from "./FoodPhoto";
export const title = (s: string) =>
  s[0].toUpperCase() + s.slice(1).replaceAll("_", " ");
function WhyThisPick({ dish }: { dish: DishCard }) {
  return (
    <div className="reasons">
      {dish.reasons.map((r, i) =>
        // Spice has the chilli meter and diet has its own label on the card.
        r.kind === "spice" || r.kind === "diet" ? null : (
          <span key={i}>
            ✓{" "}
            {r.kind === "allergen_not_listed"
              ? title(r.allergen) + " not listed"
              : r.kind === "under_budget"
                ? formatINR(r.amount) + " under budget"
                : r.kind === "under_time"
                  ? r.minutes + " min under your limit"
                  : "Open now"}
          </span>
        ),
      )}
    </div>
  );
}
/** Five chillies, filled up to the dish's real spice level (0–5). */
export function ChilliMeter({ level }: { level: number }) {
  return (
    <span
      className="chillies"
      role="img"
      aria-label={level ? `Spice ${level} of 5` : "Not spicy"}
      title={level ? `Spice ${level} of 5` : "Not spicy"}
    >
      {[1, 2, 3, 4, 5].map((i) => (
        <svg
          key={i}
          viewBox="0 0 16 16"
          aria-hidden="true"
          className={i <= level ? "on" : ""}
        >
          <path d="M11.5 2.5c-.6.2-1 .8-1 1.4C6.8 4.6 3.6 8 2.3 12.6c-.2.8.6 1.5 1.4 1.1 4.4-2 7.8-5.4 8.9-9.2.6 0 1.2-.4 1.4-1" />
        </svg>
      ))}
    </span>
  );
}
const dietLabel = (d: DishCard) =>
  d.veg_type === "veg"
    ? d.jain_friendly
      ? "Vegetarian · Jain-friendly"
      : "Vegetarian"
    : d.veg_type === "egg"
      ? "Contains egg"
      : "Non-vegetarian";
/** The same diet and allergen rules the server enforces, applied to this card. */
export function matches(d: DishCard, l?: Restrictions) {
  if (!l) return undefined;
  const conflicts = d.allergens.filter((a) => l.avoid.includes(a));
  const diet =
    (l.diet === "veg" && d.veg_type !== "veg") ||
    (l.diet === "eggetarian" && d.veg_type === "nonveg") ||
    (l.diet === "jain" && (!d.jain_friendly || d.veg_type !== "veg"));
  return {
    ok: !conflicts.length && !diet,
    conflicts,
    avoids: l.avoid.length > 0,
  };
}
export function DishRecommendation({
  dish: d,
  summary,
  first,
  limits,
}: {
  dish: DishCard;
  first: boolean;
  summary: string;
  limits?: Restrictions;
}) {
  const fit = matches(d, limits);
  // The card already presents the exact catalogue attributes. Keep the rest of the reply.
  const details = summary.replace(dishSummary(d) + "\n", "").trim();
  return (
    <section className="dish">
      <FoodPhoto first={first} name={d.name} />
      <div className="info">
        <strong className="eyebrow">
          <i className={d.veg_type === "veg" ? "veg" : "nonveg"} /> GENIE’S PICK
        </strong>
        <h3>{d.name.split(" (")[0]}</h3>
        <p>
          {d.restaurant.name}{" "}
          {d.name.includes(" (")
            ? " · " + d.name.split(" (")[1].replace(")", "")
            : ""}{" "}
          · ★ {d.rating}
        </p>
        <div className="price row">
          <strong>{formatINR(d.price)}</strong>
          <Clock3 size={15} /> ~{d.eta_minutes} min{" "}
          <ChilliMeter level={d.spice_level} />
        </div>
        <p className="facts">
          <span
            className={d.veg_type === "veg" ? "dietLabel isVeg" : "dietLabel"}
          >
            {dietLabel(d)}
          </span>
          <span>
            {d.allergens.length
              ? "Lists: " + d.allergens.map(title).join(", ")
              : "No allergens listed"}
          </span>
        </p>
        {fit?.ok && (
          <p className="fit">
            ✓ Matches your preferences
            {fit.avoids && <small> · No listed allergen conflicts</small>}
          </p>
        )}
        <WhyThisPick dish={d} />
        {details && <p className="dishSummary">{details}</p>}
      </div>
    </section>
  );
}
