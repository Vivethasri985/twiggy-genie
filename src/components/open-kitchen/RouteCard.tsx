import { useEffect, useRef, useState } from "react";
import type { Tracking } from "@/lib/genie/events";
import { GenieMascot } from "./GenieMascot";

/**
 * An illustrated, simulated delivery route. Positions come only from the
 * order's own timeline and estimated delivery time; no GPS, no address.
 */
const ROUTE =
  "M84 118 C 112 118, 116 70, 150 70 S 206 112, 246 104 S 292 62, 318 58";

function progressOf(o: Tracking, now: number) {
  // Stop just short of the pin so the destination stays visible.
  if (o.status === "DELIVERED") return 0.88;
  if (o.status !== "OUT_FOR_DELIVERY") return 0;
  const out = o.timeline.find((t) => t.status === "OUT_FOR_DELIVERY")?.at;
  const start = out ? Date.parse(out) : NaN;
  const end = Date.parse(o.estimated_delivery_at);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start)
    return 0.5;
  return Math.min(0.86, Math.max(0.02, (now - start) / (end - start)));
}

function countdown(o: Tracking, now: number) {
  const end = Date.parse(o.estimated_delivery_at);
  if (!Number.isFinite(end)) return null;
  const s = Math.max(0, Math.round((end - now) / 1000));
  if (s === 0) return "now";
  return s >= 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s} s`;
}

const caption: Record<Tracking["status"], string> = {
  PLACED: "Order placed. Waiting for the kitchen.",
  ACCEPTED: "The kitchen accepted your order.",
  PREPARING: "Your food is being prepared.",
  OUT_FOR_DELIVERY: "On the way to you.",
  DELIVERED: "Delivered. Enjoy your meal!",
  CANCELLED: "This order was cancelled. Nothing is on the way.",
};

export function RouteCard({
  order: o,
  live,
}: {
  order: Tracking;
  live: string;
}) {
  const path = useRef<SVGPathElement>(null);
  const [now, setNow] = useState(() => Date.now());
  const [point, setPoint] = useState({ x: 84, y: 118, angle: 0 });
  const moving = o.status === "OUT_FOR_DELIVERY";

  useEffect(() => {
    if (o.status === "DELIVERED" || o.status === "CANCELLED") return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [o.status]);

  const progress = progressOf(o, now);
  useEffect(() => {
    const p = path.current;
    if (!p) return;
    const length = p.getTotalLength();
    const a = p.getPointAtLength(progress * length);
    const b = p.getPointAtLength(Math.min(length, progress * length + 1));
    const angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
    setPoint({ x: a.x, y: a.y, angle: Math.max(-35, Math.min(35, angle)) });
  }, [progress]);

  const left = moving ? countdown(o, now) : null;
  const cancelled = o.status === "CANCELLED";
  const delivered = o.status === "DELIVERED";

  return (
    <figure
      className={"route " + o.status.toLowerCase()}
      aria-label="Simulated delivery route"
    >
      <svg viewBox="0 0 360 150" role="img" aria-hidden="true">
        {/* blocks and buildings */}
        <rect
          x="0"
          y="0"
          width="360"
          height="150"
          rx="18"
          fill="var(--cream)"
        />
        <g fill="#efe5d6">
          <rect x="96" y="12" width="54" height="40" rx="6" />
          <rect x="168" y="20" width="40" height="32" rx="6" />
          <rect x="200" y="118" width="62" height="24" rx="6" />
          <rect x="16" y="20" width="44" height="34" rx="6" />
        </g>
        <g fill="#e3d6c3">
          <rect x="104" y="20" width="8" height="8" rx="2" />
          <rect x="120" y="20" width="8" height="8" rx="2" />
          <rect x="136" y="20" width="8" height="8" rx="2" />
          <rect x="176" y="28" width="8" height="8" rx="2" />
          <rect x="192" y="28" width="8" height="8" rx="2" />
        </g>
        {/* trees */}
        <g fill="#7fa98a">
          <circle cx="78" cy="40" r="9" />
          <circle cx="226" cy="40" r="10" />
          <circle cx="282" cy="124" r="9" />
          <circle cx="172" cy="128" r="8" />
          <circle cx="340" cy="112" r="8" />
        </g>
        {/* road and the dotted route */}
        <path
          d={ROUTE}
          fill="none"
          stroke="#e7ded0"
          strokeWidth="14"
          strokeLinecap="round"
        />
        <path
          ref={path}
          className="routeLine"
          d={ROUTE}
          fill="none"
          stroke={cancelled ? "#b9b2a8" : "var(--forest)"}
          strokeWidth="2.5"
          strokeDasharray="2 7"
          strokeLinecap="round"
        />
        {/* restaurant */}
        <g transform="translate(26 88)">
          <rect
            x="0"
            y="10"
            width="40"
            height="30"
            rx="4"
            fill="white"
            stroke="var(--forest)"
            strokeWidth="2"
          />
          <path d="M-3 12 h46 l-5 -10 h-36 Z" fill="var(--burnt)" />
          <path
            d="M14 40 v-12 h12 v12"
            fill="var(--cream)"
            stroke="var(--forest)"
            strokeWidth="2"
          />
        </g>
        {/* destination marker: no address, just "you" */}
        <g transform="translate(318 58)">
          <path
            d="M0 0 C -12 -14, -11 -30, 0 -30 C 11 -30, 12 -14, 0 0 Z"
            fill="var(--forest)"
          />
          <circle cx="0" cy="-20" r="5" fill="var(--porcelain)" />
        </g>
        {/* scooter */}
        {!cancelled && (
          <g
            className={"scooter" + (moving ? " moving" : "")}
            style={{
              transform: `translate(${point.x}px, ${point.y}px) rotate(${point.angle}deg)`,
            }}
          >
            <g transform="translate(-14 -20)">
              <circle cx="6" cy="18" r="4.5" fill="var(--ink)" />
              <circle cx="24" cy="18" r="4.5" fill="var(--ink)" />
              <path
                d="M4 14 h14 l4 -8 h4 l-3 8 h3 v4 h-22 Z"
                fill="var(--burnt)"
              />
              <rect
                x="6"
                y="4"
                width="10"
                height="9"
                rx="2"
                fill="var(--forest)"
              />
              <circle cx="20" cy="2" r="3" fill="var(--forest)" />
            </g>
          </g>
        )}
      </svg>
      <figcaption>
        <strong>{caption[o.status]}</strong>
        {left && (
          <span className="eta">
            {left === "now" ? "Arriving now" : `Arriving in about ${left}`}
          </span>
        )}
        <small>
          Simulated delivery, sped up for the demo. No real courier or GPS.
          {live === "Paused" && " Live updates paused."}
        </small>
      </figcaption>
      {delivered && (
        <div className="cheer" aria-hidden="true">
          <GenieMascot size={56} mood="success" />
        </div>
      )}
    </figure>
  );
}
