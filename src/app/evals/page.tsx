import local from "../../../evals/latest.json";
import offline from "../../../evals/offline.json";
import hosted from "../../../evals/production.json";
import first from "../../../evals/results/2026-12-22T18-45-28.848Z.json";
import second from "../../../evals/results/2026-12-23T04-44-24.389Z.json";
import rateLimited from "../../../evals/results/2026-12-22T18-27-16.583Z.json";
import Link from "next/link";
import { AtAGlance, type Report } from "@/components/evals/AtAGlance";

const excludedRun = rateLimited as Report & { rows: { notes: string }[] };

export default function Evals() {
  return (
    <main className="secondary mx-auto w-full max-w-4xl px-6 py-16 text-emerald-950">
      <Link href="/">← Genie</Link> ·{" "}
      <Link href="/playground">Attack Arena</Link>
      <h1 className="mt-10 text-4xl font-bold">Evaluation report</h1>
      <p className="mt-5">
        The hosted run includes public network time. Both local runs use
        disposable Postgres. Estimated model costs use reported tokens and
        exclude hosting. Failures are included in the case counts.
      </p>
      <AtAGlance
        trend={[first, second, hosted] as Report[]}
        modes={[
          { label: "Offline parser (no AI)", r: offline as Report },
          { label: "Local Gemini", r: local as Report },
          { label: "Production Gemini", r: hosted as Report },
        ]}
        attacksFrom={local as Report}
        excluded={{ report: excludedRun, rows: excludedRun.rows }}
      />
      <h2 className="mt-12 text-2xl font-bold">Full reports</h2>
      {[hosted, local, offline].map((data) => (
        <div key={data.date}>
          <h2 className="my-5 text-2xl font-bold">
            {data.model === "offline"
              ? "Offline parser · No Gemini calls"
              : (data === hosted ? "Production · " : "Local · ") +
                data.model}{" "}
            · {data.date.slice(0, 10)} · {data.commit.slice(0, 7)}
          </h2>
          {"remaining" in data && Number(data.remaining) > 0 ? (
            <p className="mb-4">
              Partial run · {String(data.remaining)} cases not attempted.
              Repeated service failures stopped the run.
            </p>
          ) : null}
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
                {s.usd === null ? "Cost unavailable" : "$" + s.usd.toFixed(5)}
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
                      <p className="text-sm">
                        {r.notes.replaceAll(",", " → ")}
                      </p>
                    </div>
                  ))}
              </details>
            </section>
          ))}
        </div>
      ))}
      <p>
        During testing, “yes please” triggered a search. Genie now recognises it
        only with a current preview and still requires separate approval for
        flagged orders.
      </p>
    </main>
  );
}
