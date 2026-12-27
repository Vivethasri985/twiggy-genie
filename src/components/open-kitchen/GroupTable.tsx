import type { GroupPlan } from "@/lib/genie/events";
import { category } from "@/lib/ui/food-category";
import { formatINR } from "@/lib/ui/currency";
import type { Send } from "./useKitchen";

/**
 * A group plan: one kitchen, one dish per person, each fitting that
 * person's limits (the server filtered every menu). Nothing is in the tray
 * until "Add all to tray"; checkout still needs the usual confirmation.
 */
export function GroupTable({
  plan,
  send,
  active,
}: {
  plan: GroupPlan;
  send: Send;
  active: boolean;
}) {
  const used = plan.budget ? Math.min(1, plan.total / plan.budget) : null;
  return (
    <section
      className="groupTable"
      aria-label={"Table for " + plan.seats.length}
    >
      <header>
        <p className="kicker">Group order · suggested table</p>
        <h3>
          Table for {plan.seats.length} <span>at {plan.restaurant.name}</span>
        </h3>
        <p className="groupMeta">
          <strong>{formatINR(plan.total)}</strong>
          {plan.budget ? " of " + formatINR(plan.budget) : ""} · ~
          {plan.eta_minutes} min · ★ {plan.restaurant.rating.toFixed(1)}
        </p>
        {used !== null && (
          <span
            className="groupBudget"
            role="img"
            aria-label={
              formatINR(plan.total) +
              " of " +
              formatINR(plan.budget!) +
              " budget"
            }
          >
            <span style={{ width: used * 100 + "%" }} />
          </span>
        )}
      </header>
      <ul>
        {plan.seats.map((s, i) => {
          const food = category(s.dish.name);
          return (
            <li key={i}>
              <span className="seatAvatar" aria-hidden="true">
                {s.name === "You" ? "You" : s.name.slice(0, 1)}
              </span>
              <span className="seatWho">
                <strong>{s.name}</strong>
                <small>{s.wants}</small>
              </span>
              {food ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  className="seatPhoto"
                  src={"/food/" + food + "-640.webp"}
                  alt=""
                  loading="lazy"
                />
              ) : (
                <span className="seatPhoto plain" aria-hidden="true" />
              )}
              <span className="seatDish">
                <strong>{s.dish.name}</strong>
                <small>
                  {s.reasons.length
                    ? s.reasons.map((r) => "✓ " + r).join("  ")
                    : "Fits your profile"}
                </small>
              </span>
              <span className="seatPrice">{formatINR(s.dish.price)}</span>
            </li>
          );
        })}
      </ul>
      <p className="groupNote">
        Checked {plan.kitchens_checked}{" "}
        {plan.kitchens_checked === 1 ? "kitchen" : "kitchens"}: the server
        filtered each person&apos;s menu by their limits and your profile.
      </p>
      {active && (
        <p className="groupNote">
          Nothing is in your tray until you tap Add all.
        </p>
      )}
      {active && (
        <div className="row groupActions">
          <button
            className="primary"
            onClick={() => send("Add the group order")}
          >
            Add all to tray
          </button>
          {plan.alternatives > 0 && (
            <button onClick={() => send("Try another kitchen")}>
              Try another kitchen
            </button>
          )}
        </div>
      )}
    </section>
  );
}
