import { dishSummary } from "@/lib/ui/copy";
import { formatINR } from "@/lib/ui/currency";
import { Clock3 } from "lucide-react";
import type { DishCard } from "@/lib/genie/events";
import { FoodPhoto } from "./FoodPhoto";
export const title = (s: string) =>
  s[0].toUpperCase() + s.slice(1).replaceAll("_", " ");
function WhyThisPick({ dish }: { dish: DishCard }) {
  return (
    <div className="reasons">
      {dish.reasons.map((r, i) =>
        r.kind === "spice" ? null : (
          <span key={i}>
            ✓{" "}
            {r.kind === "diet"
              ? r.label
              : r.kind === "allergen_not_listed"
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
export function DishRecommendation({
  dish: d,
  summary,
  first,
}: {
  dish: DishCard;
  first: boolean;
  summary: string;
}) {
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
          <span>Spice {d.spice_level}/5</span>
        </div>
        <WhyThisPick dish={d} />
        {details && <p className="dishSummary">{details}</p>}
      </div>
    </section>
  );
}
