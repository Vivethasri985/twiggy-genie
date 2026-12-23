import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Account } from "./AppShell";
import {
  GenieEvent,
  type Cart,
  type Restrictions,
  type Ticket,
  type Dishes,
  type Tracking,
} from "@/lib/genie/events";
export type Message = {
  user: string;
  reply: string;
  steps: Ticket[];
  order?: Tracking;
  dishes?: Dishes;
  fallback?: string;
};
export type Clear = "minutes" | "budget" | "spice";
export type Send = (
  text: string,
  extra?: boolean,
  clear?: Clear,
) => Promise<void>;
export function useKitchen() {
  const [listening, setListening] = useState(false);
  const router = useRouter();
  const [account, setAccount] = useState<Account | null>(null),
    [loading, setLoading] = useState(true);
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
    lock = useRef(false);
  useEffect(() => {
    let active = true;
    (async () => {
      const r = await fetch("/api/profile");
      if (!active) return;
      setInput(sessionStorage.getItem("draft") ?? "");
      if (r.status === 401) return;
      if (!r.ok) throw Error();
      const profile = await r.json();
      const res = await fetch("/api/commerce/view_cart", {
        method: "POST",
        body: "{}",
      });
      if (!res.ok) throw Error();
      const data = await res.json();
      if (active) {
        setAccount(profile);
        setCart(data.cart);
        sessionStorage.removeItem("draft");
      }
    })()
      .catch(() =>
        setNotice("Your account could not be loaded. Refresh to reconnect."),
      )
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);
  const invalidate = useCallback(() => {
    key.current = undefined;
    setApproval(undefined);
  }, []);
  const send: Send = useCallback(
    async (text, extra = false, clear) => {
      text = text.trim();
      if (!text || lock.current || loading) return;
      if (!account) {
        sessionStorage.setItem("draft", text);
        router.push("/settings/tokens");
        return;
      }
      const old = key.current;
      invalidate();
      lock.current = true;
      setBusy(true);
      setNotice("");
      setInput("");
      setClearing(clear);
      const msg: Message = {
        user: extra ? "Confirm again" : text,
        reply: "",
        steps: [],
      };
      setMessages((ms) => [...ms, { ...msg }]);
      const update = () =>
        setMessages((ms) => [...ms.slice(0, -1), { ...msg }]);
      try {
        const res = await fetch("/api/genie", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text,
            approval: old,
            extra,
            clear: clear ? [clear] : undefined,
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
    [account, loading, router, invalidate],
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
