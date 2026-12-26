import { useEffect, useRef, useState } from "react";
import { tracking, type Tracking } from "@/lib/genie/events";
import type { Send } from "./useKitchen";
import { RouteCard } from "./RouteCard";
const labels = {
  PLACED: "Placed",
  ACCEPTED: "Accepted",
  PREPARING: "Preparing",
  OUT_FOR_DELIVERY: "Out for delivery",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};
const clock = (s: string) =>
  new Date(s).toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
  });
/** Consecutive tracking failures before showing "Paused". */
export const MAX_FAILURES = 4;
export function useTracking(latest?: Tracking) {
  const [data, setData] = useState<Tracking>(),
    [state, setState] = useState("Connecting"),
    [attempt, refresh] = useState(0);
  const failures = useRef(0);
  const [stamp, setStamp] = useState("");
  const order =
    data?.id === latest?.id &&
    data &&
    latest &&
    data.timeline.length >= latest.timeline.length &&
    latest.status !== "CANCELLED"
      ? data
      : latest;
  const done = order?.status === "DELIVERED" || order?.status === "CANCELLED",
    id = latest?.id;
  useEffect(() => {
    if (!id || done) return;
    const stream = new EventSource(
      "/api/tracking?id=" + encodeURIComponent(id),
    );
    // The server ends each stream after 45 s, so reconnect quietly and only
    // show "Paused" after repeated failures without any update in between.
    let retry: ReturnType<typeof setTimeout> | undefined;
    const pause = () => {
      stream.close();
      setState("Paused");
    };
    // Every problem (dropped stream, "unavailable", unreadable update) gets
    // the same bounded retry: the 4th failure in a row pauses.
    const reconnect = () => {
      stream.close();
      if (++failures.current >= MAX_FAILURES) return pause();
      retry = setTimeout(() => refresh((x) => x + 1), 1500);
    };
    stream.onopen = () => setState("Live");
    stream.onmessage = (e) => {
      try {
        const value = tracking.parse(JSON.parse(e.data));
        if (value.id === id) setData(value);
        failures.current = 0;
      } catch {
        reconnect();
      }
    };
    stream.addEventListener("unavailable", reconnect);
    stream.onerror = reconnect;
    return () => {
      clearTimeout(retry);
      stream.close();
    };
  }, [id, done, attempt]);
  useEffect(() => {
    if (latest?.status !== "PLACED") return;
    const start = setTimeout(() => setStamp(latest.id), 0),
      end = setTimeout(() => setStamp(""), 1200);
    return () => {
      clearTimeout(start);
      clearTimeout(end);
    };
  }, [latest]);
  return {
    order,
    state: done ? "Finished" : state,
    success: !!order && order.id === stamp && order.status === "PLACED",
    retry: () => {
      failures.current = 0;
      setState("Connecting");
      refresh((x) => x + 1);
    },
  };
}
export function OrderTimeline({
  tracker,
  send,
}: {
  tracker: ReturnType<typeof useTracking>;
  send: Send;
}) {
  const { order: o, state } = tracker;
  if (!o) return null;
  const steps =
    o.status === "CANCELLED"
      ? o.timeline.map((t) => t.status)
      : (Object.keys(labels).filter(
          (s) => s !== "CANCELLED",
        ) as Tracking["status"][]);
  return (
    <section className="timeline">
      <div className="row between">
        <h3>{labels[o.status]}</h3>
        <span>{state}</span>
      </div>
      {o.status !== "CANCELLED" && (
        <p>Estimated by {clock(o.estimated_delivery_at)} · simulated</p>
      )}
      <RouteCard order={o} live={state} />
      <ol>
        {steps.map((step) => {
          const at = o.timeline.find((t) => t.status === step)?.at;
          return (
            <li
              key={step}
              className={at ? "reached" : ""}
              aria-current={step === o.status ? "step" : undefined}
            >
              {labels[step]} {at && <time>{clock(at)}</time>}
            </li>
          );
        })}
      </ol>
      {state === "Paused" && (
        <button className="pill" onClick={tracker.retry}>
          Live updates paused — Refresh
        </button>
      )}
      {o.cancellable && (
        <button className="pill" onClick={() => send("Cancel my order")}>
          Cancel order
        </button>
      )}
    </section>
  );
}
