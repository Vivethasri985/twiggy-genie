import { formatINR } from "@/lib/ui/currency";
import Link from "next/link";
import { LockKeyhole, X } from "lucide-react";
import { title } from "./DishRecommendation";
import type { Clear, Kitchen } from "./useKitchen";
export const diets: Record<string, string> = {
  veg: "Vegetarian",
  nonveg: "Non-vegetarian",
  eggetarian: "Eggetarian",
  jain: "Jain",
};
export const exclusion = (name: string) => title(name) + " excluded";
export function ConstraintBar({ k }: { k: Kitchen }) {
  const p = k.account,
    l = k.limits;
  if (!p) return null;
  function locked(label: string, profile = true, compact = label) {
    return (
      <Link
        href="/settings/tokens"
        className="locked"
        key={label}
        aria-label={
          (profile && compact !== label ? compact + " · " : "") +
          label +
          (profile ? " · profile. Edit preferences" : " · chat restriction")
        }
      >
        <LockKeyhole size={13} />
        <span className={profile ? "profileFull" : undefined}>
          {label} · {profile ? "profile" : "chat"}
        </span>
        {profile && <span className="profileShort">{compact}</span>}
      </Link>
    );
  }
  function chip(key: Clear, label: string, name: string) {
    return (
      <button
        disabled={k.busy}
        aria-busy={k.clearing === key}
        aria-label={"Remove " + name + " limit — " + label}
        onClick={() => k.send("Remove my " + name + " limit", false, key)}
      >
        {label}
        {k.clearing === key ? "…" : <X size={14} />}
      </button>
    );
  }
  return (
    <div className="prefs">
      <b>Active preferences</b>
      {locked(diets[p.diet], true, p.diet === "veg" ? "Veg" : diets[p.diet])}
      {p.allergens.map((a) =>
        locked(exclusion(a), true, "No " + a.replaceAll("_", " ")),
      )}
      {l?.diet && l.diet !== p.diet && locked(diets[l.diet], false)}
      {l?.avoid
        .filter((a) => !p.allergens.includes(a))
        .map((a) => locked(exclusion(a), false))}
      {l?.budget &&
        chip("budget", formatINR(l.budget) + " max", formatINR(l.budget))}
      {l?.minutes &&
        chip("minutes", "Within " + l.minutes + " min", l.minutes + " minute")}
      {l && l.minSpice !== null
        ? chip(
            "spice",
            l.minSpice === 4 ? "Spicy" : "Spice ≥ " + l.minSpice,
            "spice",
          )
        : l && l.maxSpice !== null
          ? chip("spice", "Milder than " + (l.maxSpice + 1), "spice")
          : null}
    </div>
  );
}
