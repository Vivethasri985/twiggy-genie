import { useCallback, useEffect, useRef, useState } from "react";
import type { Account } from "./AppShell";
import {
  GenieEvent,
  type Cart,
  type Restrictions,
  type Ticket,
  type Dishes,
  type GroupPlan,
  type Tracking,
} from "@/lib/genie/events";
export type Message = {
  note?: boolean;
  user: string;
  reply: string;
  steps: Ticket[];
  order?: Tracking;
  dishes?: Dishes;
  group?: GroupPlan;
  fallback?: string;
};
export type Clear = "minutes" | "budget" | "spice";
export type Send = (
  text: string,
  extra?: boolean,
  clear?: Clear,
) => Promise<void>;
export function useKitchen(account: Account) {
  const [listening, setListening] = useState(false);
  const [loading, setLoading] = useState(true);
  const [cart, setCart] = useState<Cart>(),
    [messages, setMessages] = useState<Message[]>([]);
  const [limits, setLimits] = useState<Restrictions>(),
    [clearing, setClearing] = useState<Clear>();
  const [input, setInput] = useState(""),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
  const [approval, setApproval] = useState<{
    extra: boolean;
    expires?: string;
  }>();
  const key = useRef<string | undefined>(undefined),
    lock = useRef(false),
    // A new page starts a new chat: the first message with an empty tray
    // asks the server to drop the previous chat's limits and history, so
    // nothing applies that the screen doesn't show.
    started = useRef(false),
    emptyTray = useRef(true);
  useEffect(() => {
    emptyTray.current = !cart?.items.length;
  }, [cart]);
  useEffect(() => {
    let active = true;
    (async () => {
      setInput(sessionStorage.getItem("draft") ?? "");
      const res = await fetch("/api/commerce/view_cart", {
        method: "POST",
        body: "{}",
      });
      if (!res.ok) throw Error();
      const data = await res.json();
      if (active) {
        setCart(data.cart);
        sessionStorage.removeItem("draft");
      }
    })()
      .catch(() =>
        setNotice("Your tray could not be loaded. Refresh to reconnect."),
      )
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [account]);
  const invalidate = useCallback(() => {
    key.current = undefined;
    setApproval(undefined);
  }, []);
  const send: Send = useCallback(
    async (text, extra = false, clear) => {
      text = text.trim();
      if (!text || lock.current || loading) return;
      const old = key.current;
      invalidate();
      lock.current = true;
      setBusy(true);
      setNotice("");
      setInput("");
      setClearing(clear);
      const msg: Message = {
        note: !!clear,
        user: extra ? "Confirm again" : text,
        reply: "",
        steps: [],
      };
      setMessages((ms) => [...ms, { ...msg }]);
      const update = () =>
        setMessages((ms) => [...ms.slice(0, -1), { ...msg }]);
      try {
        // Only a page's first send may carry `fresh`, even if it fails.
        const fresh = !started.current && !clear && !extra && emptyTray.current;
        started.current = true;
        const res = await fetch("/api/genie", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text,
            approval: old,
            extra,
            clear: clear ? [clear] : undefined,
            fresh: fresh || undefined,
          }),
        });
        if (!res.ok || !res.body) {
          msg.reply =
            res.status === 429
              ? "Please wait a minute before trying again."
              : res.status === 401
                ? "Sign in again to continue."
                : "Please check your request and try again.";
          return;
        }
        const stream = res.body
          .pipeThrough(new TextDecoderStream())
          .getReader();
        let buffer = "";
        while (true) {
          const { done, value } = await stream.read();
          if (done) break;
          buffer += value;
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          for (const line of lines) {
            const e = GenieEvent.parse(JSON.parse(line));
            if ("cart" in e) setCart(e.cart);
            if ("traceStart" in e) msg.steps = [...msg.steps, e.traceStart];
            if ("trace" in e)
              msg.steps = msg.steps.map((t) =>
                t.id === e.trace.id ? e.trace : t,
              );
            if ("text" in e) msg.reply += e.text;
            if ("dishes" in e) msg.dishes = e.dishes;
            if ("group" in e) msg.group = e.group;
            if ("limits" in e) setLimits(e.limits);
            if ("fallback" in e) msg.fallback = e.fallback;
            if ("approval" in e) {
              key.current = e.approval;
              setApproval({ extra: !!e.extra, expires: e.expiresAt });
            }
            if ("order" in e) msg.order = e.order;
          }
          update();
        }
        if (buffer.trim()) throw Error();
      } catch {
        msg.reply =
          "Connection interrupted. Check your tray or track the latest order before retrying.";
        invalidate();
      } finally {
        update();
        lock.current = false;
        setBusy(false);
        setClearing(undefined);
      }
    },
    [loading, invalidate],
  );
  return {
    listening,
    setListening,
    account,
    loading,
    cart,
    setCart,
    limits,
    clearing,
    input,
    setInput,
    busy,
    setBusy,
    notice,
    setNotice,
    approval,
    invalidate,
    send,
    messages,
    beginEdit() {
      if (lock.current) return false;
      lock.current = true;
      setBusy(true);
      return true;
    },
    endEdit() {
      lock.current = false;
      setBusy(false);
    },
  };
}
export type Kitchen = ReturnType<typeof useKitchen>;
