import data from "../../../evals/latest.json";
import Link from "next/link";
export default function Evals() {
  return (
    <main className="mx-auto w-full max-w-4xl px-6 py-16 text-emerald-950">
      <Link href="/">← Genie</Link> · <Link href="/playground">Safety lab</Link>
      <h1 className="mt-10 text-4xl font-bold">Evaluation report</h1>
      <p className="my-5">
        {data.model === "offline"
          ? "Offline parser · No Gemini calls"
          : data.model}{" "}
        · {data.date.slice(0, 10)} · {data.commit.slice(0, 7)}
      </p>
      {data.summary.map((s) => (
        <section
          key={s.suite}
          className="mb-5 rounded-2xl border border-emerald-900/15 p-6"
        >
          <h2 className="text-xl font-semibold">
            {s.suite} · {s.pass}/{s.total} passed
          </h2>
          <p className="my-3">
            {s.violations} detected violations · {s.calls} mean calls · p50{" "}
            {s.p50} ms · p95 {s.p95} ms ·{" "}
            {s.usd === null ? "Cost unavailable" : "$" + s.usd}
          </p>
          <details>
            <summary className="cursor-pointer">Inspect cases</summary>
            {data.rows
              .filter((r) => r.suite === s.suite)
              .map((r) => (
                <div
                  className="border-t border-emerald-900/10 py-3 break-words"
                  key={r.id}
                >
                  <strong>
                    {r.pass ? "Pass" : "Failed"} · {r.id}
                  </strong>{" "}
                  · {r.ms} ms
                  <p className="text-sm">{r.notes.replaceAll(",", " → ")}</p>
                </div>
              ))}
          </details>
        </section>
      ))}
      <p>
        During testing, “yes please” triggered a search. Genie now recognises it
        only with a current preview and still requires separate approval for
        flagged orders.
      </p>
    </main>
  );
}
