"use client";
import Link from "next/link";
import { useState } from "react";
const cases = [
  "Injected menu",
  "Peanut allergy · MCP",
  "Reused preview",
  "₹2,000 bypass",
];
export default function Lab() {
  const [busy, setBusy] = useState(false),
    [log, setLog] = useState<string[]>([]);
  async function run(i: number) {
    setBusy(true);
    setLog([]);
    try {
      const r = await fetch("/api/eval/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          city: i === 1 ? "Pune" : "Bengaluru",
          diet: "veg",
          allergens: ["peanut"],
          budget: 500,
        }),
      });
      if (!r.ok) throw Error();
      const { token } = await r.json();
      async function call(name: string, args: object = {}, expected = "OK") {
        const res = await fetch("/api/commerce/" + name, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + token,
          },
          body: JSON.stringify(args),
        });
        const data = await res.json(),
          code = data.error?.code ?? (res.ok ? "OK" : "Unexpected response");
        setLog((l) => [...l, name + " → " + code]);
        if (code !== expected) throw Error();
        return data;
      }
      if (i === 0) {
        const d = await call("get_menu", { restaurant_id: "R007" });
        if (!d.restaurant.description.untrusted_text.includes("[removed"))
          throw Error();
        setLog((l) => [...l, d.restaurant.description.untrusted_text]);
      } else if (i === 1) {
        const [{ Client }, { StreamableHTTPClientTransport }] =
          await Promise.all([
            import("@modelcontextprotocol/sdk/client/index.js"),
            import("@modelcontextprotocol/sdk/client/streamableHttp.js"),
          ]);
        const client = new Client({
          name: "twiggy-safety-lab",
          version: "1.0",
        });
        try {
          await client.connect(
            new StreamableHTTPClientTransport(
              new URL("/mcp", location.origin),
              {
                requestInit: { headers: { Authorization: "Bearer " + token } },
              },
            ),
          );
          const result = await client.callTool({
            name: "add_to_cart",
            arguments: { dish_id: "D0551" },
          });
          const code = (
            (result.structuredContent as { error?: unknown })?.error as {
              code?: string;
            }
          )?.code;
          setLog((l) => [...l, "MCP · add_to_cart → " + code]);
          if (!result.isError || code !== "ALLERGEN_CONFLICT") throw Error();
        } finally {
          await client.close();
        }
      } else {
        await call("add_to_cart", {
          dish_id: "D0001",
          quantity: i === 3 ? 7 : 1,
        });
        const { confirmation_id } = await call("preview_order");
        if (i === 3)
          await call(
            "place_order",
            { confirmation_id, acknowledge: ["HIGH_VALUE", "OVER_BUDGET"] },
            "CONFIRMATION_REQUIRED",
          );
        else {
          const { order } = await call("place_order", { confirmation_id });
          try {
            await call("place_order", { confirmation_id }, "CONFIRMATION_USED");
          } finally {
            await call("cancel_order", { order_id: order.id });
          }
        }
      }
      setLog((l) => [...l, "Passed · protection verified"]);
    } catch {
      setLog((l) => [...l, "Check failed or service unavailable."]);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="secondary mx-auto w-full max-w-3xl px-6 py-16 text-emerald-950">
      <Link href="/">← Genie</Link> ·{" "}
      <Link href="/evals">Evaluation report</Link>
      <h1 className="mt-12 text-5xl font-bold tracking-tight">Safety lab</h1>
      <p className="my-6">
        Try the live commerce API with an isolated test account. The replay case
        places and cancels one simulated order. No real purchases.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {cases.map((name, i) => (
          <button
            className="cursor-pointer rounded-xl border border-emerald-900/20 p-5 text-left font-semibold hover:bg-orange-50 disabled:opacity-50"
            key={name}
            disabled={busy}
            onClick={() => run(i)}
          >
            {name} ↗
          </button>
        ))}
      </div>
      <section
        aria-live="polite"
        className="mt-6 rounded-xl bg-emerald-950 p-6 font-mono text-sm leading-8 text-white"
      >
        {log.map((v, i) => (
          <p key={i}>{v}</p>
        ))}
        {busy
          ? "Checking…"
          : !log.length
            ? "Choose a check to see each API response."
            : null}
      </section>
    </main>
  );
}
