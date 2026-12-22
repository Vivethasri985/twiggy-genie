"use client";
import { Dictate, ReadReply } from "./voice";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { outputs } from "@/lib/mcp/tools";
import type { z } from "zod";
import "./genie.css";
type Cart = z.output<typeof outputs.view_cart>["cart"];
type Trace = { name: string; arguments: object; ms: number; status: string };
type Message = {
  user: string;
  reply: string;
  steps: Trace[];
  approval?: string;
  extra?: boolean;
  order?: { id: string; status: string };
};
type Account = {
  city: string;
  diet: string;
  budget: number | null;
  allergens: string[];
  addressLine: string;
};
const suggestions = [
  ["A little heat", "Something spicy under ₹300 in 30 minutes", "🌶️"],
  ["Comfort food", "Paneer biryani for two", "🍚"],
  ["Sweet tooth", "A dessert under ₹150", "🍮"],
];
function Genie({ small = false }: { small?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      width={small ? 38 : 110}
      viewBox="0 0 110 94"
      fill="none"
      stroke="currentColor"
      strokeWidth="4"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M14 54C14 8 90 2 96 54Z" fill="#ff8457" />
      <circle cx="51" cy="14" r="6" fill="#ffdf7a" />
      <path d="M9 55H101Q98 84 55 86Q14 83 9 55Z" fill="#ffdfa1" />
      <path d="M38 36v5m26-5v5M47 43q5 6 10 0M4 55h102" />
      <path
        fill="#f6d646"
        strokeWidth="2.5"
        d="M91 4q0 11 11 12-11 1-11 12-1-11-12-12Q90 15 91 4Z"
      />
      <path d="M11 24v10m-5-5h10M96 74l6 7M99 73l7 1" strokeWidth="3" />
    </svg>
  );
}
export default function Home() {
  const router = useRouter();
  const [account, setAccount] = useState<Account | null>(null);
  const [cart, setCart] = useState<Cart>();
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [notice, setNotice] = useState("");
  const bottom = useRef<HTMLDivElement>(null);
  const last = messages.at(-1);
  const tracked = messages.findLast((m) => m.order)?.order;
  const trackingId =
    tracked && !["DELIVERED", "CANCELLED"].includes(tracked.status)
      ? tracked.id
      : null;
  useEffect(() => {
    if (!trackingId || busy) return;
    const stream = new EventSource(
      "/api/tracking?id=" + encodeURIComponent(trackingId),
    );
    stream.onmessage = (e) => {
      const order = JSON.parse(e.data);
      if (order.id === trackingId)
        setMessages((old) =>
          old.map((m) =>
            m.order?.id === order.id && m.order?.status !== order.status
              ? { ...m, order }
              : m,
          ),
        );
    };
    stream.addEventListener("unavailable", () => stream.close());
    return () => stream.close();
  }, [trackingId, busy]);
  useEffect(() => {
    let active = true;
    async function load() {
      const r = await fetch("/api/profile");
      if (r.status === 401) {
        if (active) setInput(sessionStorage.getItem("draft") ?? "");
        return;
      }
      if (!r.ok) throw Error();
      const p = await r.json();
      const res = await fetch("/api/commerce/view_cart", {
        method: "POST",
        body: "{}",
      });
      if (!res.ok) throw Error();
      const data = await res.json();
      if (active) {
        setAccount(p);
        setCart(data.cart);
        setInput(sessionStorage.getItem("draft") ?? "");
        sessionStorage.removeItem("draft");
      }
    }
    load().catch(() =>
      setNotice("Your account could not be loaded. Refresh to reconnect."),
    );
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "nearest" });
  }, [messages]);
  async function send(text: string, extra = false) {
    if (!text.trim() || busy) return;
    if (!account) {
      sessionStorage.setItem("draft", text);
      router.push("/settings/tokens");
      return;
    }
    setDrawer(false);
    setBusy(true);
    setInput("");
    const msg: Message = {
      user: extra ? "Confirm anyway" : text,
      reply: "",
      steps: [],
    };
    const update = () => setMessages([...messages, { ...msg }]);
    update();
    try {
      const res = await fetch("/api/genie", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, approval: last?.approval, extra }),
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
      const stream = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      while (true) {
        const { done, value } = await stream.read();
        if (done) break;
        buffer += value;
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          const event = JSON.parse(line);
          if (event.cart) setCart(event.cart);
          if (event.trace) msg.steps = [...msg.steps, event.trace];
          if (event.text) msg.reply += event.text;
          if (event.approval) {
            msg.approval = event.approval;
            msg.extra = event.extra;
          }
          if (event.order) msg.order = event.order;
        }
        update();
      }
    } catch {
      msg.reply =
        "Connection interrupted. Check your cart or track the latest order before retrying.";
      delete msg.approval;
    } finally {
      setBusy(false);
      update();
    }
  }
  return (
    <main className="genie">
      <header>
        <div className="brand">
          <Genie small />
          twiggy<span>genie</span>
        </div>
        <div className="topActions">
          <Link className="labLink" href="/playground">
            Safety lab
          </Link>
          <button className="mobileCart" onClick={() => setDrawer(!drawer)}>
            Cart ({cart?.item_count ?? 0})
          </button>
          <Link href="/settings/tokens">
            {account ? account.city + "  ·  Profile" : "Sign in  ↗"}
          </Link>
        </div>
      </header>
      <div className="workspace">
        <section className="dialogue">
          {!messages.length ? (
            <div className="intro">
              <Genie />
              <h1>
                What are you
                <br />
                <em>craving today?</em>
              </h1>
              <p>Tell me your taste, budget and timing. I’ll find a match.</p>
              <div className="prompts">
                {suggestions.map(([title, prompt, icon]) => (
                  <button key={title} onClick={() => setInput(prompt)}>
                    <span>{icon}</span>
                    <strong>{title}</strong>
                    <small>{prompt}</small>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="history" aria-live="polite">
              {messages.map((m, i) => (
                <article key={i}>
                  <div className="bubble">{m.user}</div>
                  <div className="answer">
                    <Genie small />
                    <div>
                      {m.steps.length > 0 && (
                        <details>
                          <summary>
                            {m.steps.length} tool calls ·{" "}
                            {m.steps.reduce((n, s) => n + s.ms, 0)} ms
                          </summary>
                          {m.steps.map((s, j) => (
                            <div className="step" key={j}>
                              <b>{s.name}</b> · {s.status} · {s.ms} ms
                              <code>{JSON.stringify(s.arguments)}</code>
                            </div>
                          ))}
                        </details>
                      )}
                      <p>{m.reply || "Checking…"}</p>
                      {m.reply && !busy && <ReadReply text={m.reply} />}
                      {m.order && (
                        <small>
                          {m.order.status} · {m.order.id}
                        </small>
                      )}
                      {i === messages.length - 1 && !busy && m.approval && (
                        <div className="approve">
                          <button onClick={() => send("yes", m.extra)}>
                            {m.extra ? "Confirm anyway" : "Place order"} · ₹
                            {cart?.total}
                          </button>
                          <button onClick={() => send("no")}>Not now</button>
                        </div>
                      )}
                      {i === messages.length - 1 && !busy && m.order && (
                        <button
                          className="track"
                          onClick={() => send("Track order")}
                        >
                          Refresh status ↻
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              ))}
              <div ref={bottom} />
            </div>
          )}
          <div className="composer">
            <Dictate disabled={busy} onDraft={setInput} />
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void send(input.trim());
              }}
            >
              <input
                maxLength={500}
                aria-label="Message Genie"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask Genie for a dish, cuisine or budget…"
              />
              <button
                disabled={busy || !input.trim()}
                aria-label="Send message"
              >
                ↑
              </button>
            </form>
            <small>
              {notice ||
                (account
                  ? "You’ll always review your order before it’s placed."
                  : "Sign in to order · Your first message will be saved as a draft.")}
            </small>
          </div>
        </section>
        <aside className={drawer ? "opened" : ""}>
          <div className="cartTitle">
            <h2>Your cart</h2>
            <span>{cart?.item_count ?? 0}</span>
            <Link className="labLink" href="/playground">
              Safety lab
            </Link>
            <button className="mobileCart" onClick={() => setDrawer(false)}>
              Close
            </button>
          </div>
          {account && (
            <div className="address">
              <small>DELIVER TO</small>
              <p>{account.addressLine}</p>
            </div>
          )}
          {cart?.items.length ? (
            <div className="items">
              <h3>{cart.restaurant?.name}</h3>
              {cart.items.map((i) => (
                <div key={i.dish.id}>
                  <p>
                    {i.quantity} × {i.dish.name}
                    <small className="why">
                      <span>
                        {i.dish.jain_friendly
                          ? "Jain friendly"
                          : i.dish.veg_type}
                      </span>
                      <span>{i.dish.eta_minutes} min</span>
                      {account?.allergens
                        .filter((a) => !i.dish.allergens.includes(a))
                        .map((a) => (
                          <span key={a}>{a} not listed</span>
                        ))}
                      {account?.budget && account.budget >= cart.total ? (
                        <span>₹{account.budget - cart.total} left</span>
                      ) : null}
                    </small>
                  </p>
                  <b>₹{i.line_total}</b>
                </div>
              ))}
              <div>
                <p>Delivery</p>Free
              </div>
              <div className="sum">
                <b>Total</b>₹{cart.total}
              </div>
              <p>Estimated arrival · {cart.eta_minutes} min</p>
              <button disabled={busy} onClick={() => send("Review cart")}>
                Review cart
              </button>
              <button disabled={busy} onClick={() => send("Clear cart")}>
                Clear cart
              </button>
            </div>
          ) : (
            <div className="empty">
              <svg
                width="100"
                viewBox="0 0 100 96"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.8"
                strokeLinejoin="round"
              >
                <circle cx="50" cy="51" r="43" fill="#eef2dc" stroke="none" />
                <path d="M24 35h52l6 45H18z" fill="#fffef6" />
                <path d="M38 43V28a12 12 0 0 1 24 0v15M42 57q8 12 16 0M34 52h4m24 0h4" />
                <path
                  fill="#fcca55"
                  d="M79 9q2 10 11 11-9 1-11 11-1-10-10-11 10-1 10-11Z"
                />
              </svg>
              <h3>Nothing in here yet</h3>
              <p>
                Tell Genie what sounds good and your picks will appear here.
              </p>
            </div>
          )}
          <footer>
            <strong>Food preferences</strong>
            <p>
              {account
                ? [
                    account.diet,
                    ...account.allergens.map((a) => "No " + a),
                    account.budget ? "₹" + account.budget + " budget" : "",
                  ]
                    .filter(Boolean)
                    .join(" · ")
                : "Save your diet, allergies and budget."}
            </p>
            <Link href="/settings/tokens">
              {account ? "Edit preferences" : "Set preferences"} ↗
            </Link>
          </footer>
        </aside>
      </div>
    </main>
  );
}
