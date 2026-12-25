import { formatINR } from "@/lib/ui/currency";
import { diets, exclusion } from "./ConstraintBar";
import { Minus, Plus, ShoppingBag, ShieldCheck, X } from "lucide-react";
import { useLayoutEffect, useEffect, useRef, useState } from "react";
import type { Kitchen } from "./useKitchen";
export function Sheet({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    const opener = document.activeElement;
    el.showModal();
    return () => {
      el.close();
      if (opener instanceof HTMLElement)
        requestAnimationFrame(() => opener.focus());
    };
  }, []);
  return (
    <dialog
      className="review"
      ref={ref}
      aria-modal="true"
      aria-label={title}
      onCancel={close}
    >
      <div className="row between">
        <h2>{title}</h2>
        <button className="pill avatar" aria-label="Close" onClick={close}>
          <X size={18} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
function BudgetIndicator({ total, budget }: { total: number; budget: number }) {
  return (
    <div className="budget">
      <div
        className="meter"
        role="img"
        aria-label={
          formatINR(total) + " of " + formatINR(budget) + " budget used"
        }
      >
        <div
          style={{
            width: Math.min(100, (total / budget) * 100) + "%",
            background: total > budget ? "var(--refused)" : "var(--cardamom)",
          }}
        />
      </div>
      <div className="row between">
        <span>Budget {formatINR(budget)}</span>
        <b>
          {formatINR(Math.abs(budget - total))}{" "}
          {total > budget ? "over" : "left"}
        </b>
      </div>
    </div>
  );
}
export function Tray({
  k,
  review,
  close,
  open,
}: {
  k: Kitchen;
  review?: boolean;
  close?: () => void;
  open: () => void;
}) {
  const { cart, approval, account, limits } = k;
  const budget = limits?.budget ?? account?.budget;
  const [error, setError] = useState("");
  const [expired, setExpired] = useState<string>();
  useEffect(() => {
    const at = approval?.expires;
    if (!at) return;
    const id = setTimeout(
      () => setExpired(at),
      Math.max(0, Date.parse(at) - Date.now()),
    );
    return () => clearTimeout(id);
  }, [approval]);
  async function change(dish_id: string, quantity: number) {
    if (!k.beginEdit()) return;
    setError("");
    try {
      const r = await fetch("/api/commerce/update_cart_item", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dish_id,
          quantity,
          diet: limits?.diet ?? undefined,
          avoid_allergens: limits?.avoid,
        }),
      });
      const data = await r.json();
      if (!r.ok) {
        setError(data.error.message + " · " + data.error.code);
        return;
      }
      k.invalidate();
      k.setCart(data.cart);
    } catch {
      k.invalidate();
      setError("Unable to verify the change. Refresh before continuing.");
    } finally {
      k.endEdit();
    }
  }
  const extra = approval?.extra;
  const stale = !!approval?.expires && approval.expires === expired;
  const over = !!limits?.budget && !!cart && cart.total > limits.budget;
  const closeAndSend = (text: string) => {
    close?.();
    void k.send(text, extra);
  };
  return (
    <section className={review ? "reviewBody" : "receipt"}>
      {!review && (
        <div className="row between">
          <h2 className="row">
            <ShoppingBag size={20} />
            Your tray
          </h2>
          <b className="count">
            {cart?.item_count ?? 0} {cart?.item_count === 1 ? "item" : "items"}
          </b>
        </div>
      )}
      {k.loading ? (
        <p role="status">Loading your tray…</p>
      ) : cart?.items.length ? (
        <>
          <p>
            {cart.restaurant?.name}
            {review && " · " + account?.city}
          </p>
          {cart.items.map(({ dish, quantity, line_total }) => (
            <div key={dish.id} className="line">
              <span>{dish.name}</span>
              <div className="row">
                <button
                  aria-label={"Remove one " + dish.name}
                  disabled={k.busy}
                  onClick={() => change(dish.id, quantity - 1)}
                >
                  <Minus size={16} />
                </button>
                <b>{quantity}</b>
                <button
                  aria-label={"Add one " + dish.name}
                  disabled={k.busy || quantity >= 20}
                  onClick={() => change(dish.id, quantity + 1)}
                >
                  <Plus size={16} />
                </button>
              </div>
              <b>{formatINR(line_total)}</b>
            </div>
          ))}
          <div className="row between">
            <span>Delivery</span>Free
          </div>
          <div className="row between total">
            <b>Total</b>
            <b>{formatINR(cart.total)}</b>
          </div>
          {budget && <BudgetIndicator total={cart.total} budget={budget} />}
          <p>
            Deliver to {account?.addressLine} ·{" "}
            {review
              ? "About " + cart.eta_minutes + " min (simulated kitchen)"
              : "~" + cart.eta_minutes + " min"}
          </p>
          <p>Diet and allergens checked by the server</p>
          {review && (
            <>
              <p>
                {[
                  diets[limits?.diet ?? account?.diet ?? ""],
                  ...(limits?.avoid ?? account?.allergens ?? []).map(exclusion),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              <div className="control">
                <ShieldCheck size={21} />
                You’re in control. Genie only places an order after your
                explicit confirmation. The server rechecks your order before
                placing it.
              </div>
            </>
          )}
          {over && (
            <p role="alert">
              {formatINR(cart.total - limits!.budget!)} above your chat limit.
              Reduce the quantity or remove the budget limit to continue.
            </p>
          )}
          {extra && (
            <p className="warning">
              {[
                cart.total > 2000 ? "Above ₹2,000" : "",
                account?.budget && cart.total > account.budget
                  ? "Above your " + formatINR(account.budget) + " budget"
                  : "",
              ]
                .filter(Boolean)
                .join(" · ")}{" "}
              · Confirm again to proceed.
            </p>
          )}
          {stale && (
            <p role="alert">Preview expired. Request a fresh review.</p>
          )}
          {!review ? (
            <button disabled={k.busy} onClick={open} className="primary">
              Review order
            </button>
          ) : (
            <>
              {approval && !stale && !over ? (
                <button
                  className="primary"
                  disabled={k.busy}
                  onClick={() => closeAndSend("yes")}
                >
                  {extra
                    ? "Confirm " + formatINR(cart.total) + " again"
                    : "Place order · " + formatINR(cart.total)}
                </button>
              ) : (
                <button
                  className="primary"
                  disabled={k.busy || over}
                  onClick={() => k.send("Review cart")}
                >
                  Review updated order
                </button>
              )}
              <button
                className="later"
                disabled={k.busy}
                onClick={() => closeAndSend("no")}
              >
                Not now
              </button>
            </>
          )}
        </>
      ) : (
        <p>Your tray is empty. Tell Genie what you’re craving.</p>
      )}
      {error && <p role="alert">{error}</p>}
      {review &&
        k.messages
          .at(-1)
          ?.steps.some((t) => "outcome" in t && t.outcome !== "ok") &&
        !approval && <p>{k.messages.at(-1)?.reply}</p>}
    </section>
  );
}
