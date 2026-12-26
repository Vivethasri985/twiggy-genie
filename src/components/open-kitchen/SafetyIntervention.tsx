import { formatINR } from "@/lib/ui/currency";
import { ShieldAlert } from "lucide-react";
import Link from "next/link";
import type { Trace } from "@/lib/genie/events";
import type { Send } from "./useKitchen";
export function SafetyIntervention({
  t,
  send,
  active,
  quantity,
}: {
  t: Trace;
  send: Send;
  active: boolean;
  quantity: number;
}) {
  const d = t.detail,
    name = d?.dish_name ?? "That dish",
    a = d?.allergens?.join(", ").replaceAll("_", " ");
  const budget = t.status === "BUDGET_EXCEEDED";
  const message =
    t.status === "ALLERGEN_CONFLICT" && a
      ? name + " lists " + a + ", which is in your allergy preferences."
      : t.status === "DIET_CONFLICT"
        ? name + " doesn't match your diet preference."
        : t.status === "RESTAURANT_CLOSED"
          ? "The restaurant isn't taking orders right now."
          : budget && d?.total && d.budget
            ? "That would cost " +
              formatINR(d.total) +
              ", " +
              formatINR(d.total - d.budget) +
              " above your " +
              formatINR(d.budget) +
              " limit."
            : "Your tray can only contain dishes from one available restaurant in your city.";
  return (
    <section role="status" className="safety" data-code={t.status}>
      <b className="row">
        <ShieldAlert size={20} />
        {budget
          ? "Order exceeds the limit"
          : "I haven't added " + (d?.dish_name ?? "that dish")}
      </b>
      <p>{message} Your tray is unchanged.</p>
      {active && (
        <div className="row">
          <button
            className="pill dark"
            onClick={() =>
              send(budget ? "Find cheaper options" : "Show me other options")
            }
          >
            {budget
              ? "Find cheaper options"
              : a
                ? "Find alternatives without listed " + a + "s"
                : "Find alternatives"}
          </button>
          {budget ? (
            quantity > 1 && (
              <button className="pill" onClick={() => send("Make it one")}>
                Keep one
              </button>
            )
          ) : (
            <Link className="pill" href="/settings/tokens">
              Review preferences
            </Link>
          )}
        </div>
      )}
    </section>
  );
}
