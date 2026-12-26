import { formatINR } from "@/lib/ui/currency";
import { useEffect } from "react";
import { Check, Clock3, LoaderCircle, X, CircleAlert } from "lucide-react";
import { describe } from "@/lib/ui/copy";
import type { Ticket } from "@/lib/genie/events";
import type { Kitchen } from "./useKitchen";
export function ViewToggle({
  xray,
  toggle,
}: {
  xray: boolean;
  toggle: (v: boolean) => void;
}) {
  useEffect(() => {
    const sync = () =>
      toggle(new URLSearchParams(location.search).get("view") === "xray");
    sync();
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, [toggle]);
  function select(view: boolean) {
    const url = new URL(location.href);
    if (view) url.searchParams.set("view", "xray");
    else url.searchParams.delete("view");
    history.replaceState(history.state, "", url);
    toggle(view);
  }
  return (
    <div className="toggle">
      {["Customer", "MCP X-Ray"].map((label, i) => (
        <button
          key={label}
          aria-pressed={xray === !!i}
          onClick={() => select(!!i)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
function ToolTicket({
  t,
  city,
  awaiting,
  expanded,
}: {
  t: Ticket;
  city: string;
  awaiting: boolean;
  expanded: boolean;
}) {
  const state =
    "outcome" in t
      ? awaiting && t.name === "preview_order" && t.outcome === "ok"
        ? "pending"
        : t.outcome
      : "processing";
  const Icon = {
    pending: Clock3,
    awaiting: Clock3,
    neutral: X,
    ok: Check,
    blocked: X,
    failed: CircleAlert,
    processing: LoaderCircle,
  }[state];
  return (
    <li className={"ticket " + state}>
      <div className="row between">
        <b className="row">
          <Icon size={16} />
          {t.name}
        </b>
        {"ms" in t && <span>{t.ms} ms</span>}
      </div>
      <p>
        {state === "pending" ? "Awaiting your confirmation" : describe(t, city)}
      </p>
      {"arguments" in t && (
        <>
          {expanded && Object.keys(t.arguments).length > 0 && (
            <code>
              {Object.entries(t.arguments)
                .map(([key, v]) =>
                  [
                    key,
                    typeof v === "number" &&
                    ["max_total", "max_price"].includes(key)
                      ? formatINR(v)
                      : String(v),
                  ].join(" "),
                )
                .join(" · ")}
            </code>
          )}
          {(expanded || t.outcome !== "ok") && <b>{t.status}</b>}
        </>
      )}
    </li>
  );
}
export function Pass({
  k,
  expanded,
  expand,
}: {
  k: Kitchen;
  expanded: boolean;
  expand?: () => void;
}) {
  const steps = k.messages.at(-1)?.steps ?? [];
  return (
    <section className="pass">
      <h2>The Pass {k.busy && <small>● Live</small>}</h2>
      <p>What Genie checked, in order</p>
      {steps.length > 0 && (
        <div className="aggregate">
          MCP execution time:{" "}
          {steps.reduce((sum, t) => sum + ("ms" in t ? t.ms : 0), 0)} ms ·{" "}
          {steps.length} calls
        </div>
      )}
      <ol>
        {(expanded ? steps : steps.slice(-4)).map((t) => (
          <ToolTicket
            key={t.id}
            t={t}
            expanded={expanded}
            city={k.account?.city ?? "your city"}
            awaiting={!!k.approval}
          />
        ))}
      </ol>
      {!expanded && <button onClick={expand}>Open MCP X-Ray</button>}
    </section>
  );
}
