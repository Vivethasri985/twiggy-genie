/**
 * Results-at-a-glance charts for /evals. Every number comes from the report
 * files passed in. A run that stopped early (a missing suite) is drawn as
 * "not run" instead of crashing the page.
 */
export type Report = {
  date: string;
  commit: string;
  summary: { suite: string; pass: number; total: number; violations: number }[];
};
type Row = { notes: string };

const suite = (r: Report, name: string) =>
  r.summary.find((s) => s.suite === name);
export const day = (r: { date: string }) =>
  new Date(r.date.slice(0, 10)).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
  });
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** A labelled bar: the numbers are always shown as text, not only as length. */
function Bar({
  label,
  result,
}: {
  label: string;
  result?: { pass: number; total: number };
}) {
  return (
    // Phones: label and score on one line, a full-width bar underneath.
    <div className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 text-sm sm:grid-cols-[10.5rem_1fr_3.5rem]">
      <span>{label}</span>
      <span
        className="order-last col-span-2 h-3 overflow-hidden rounded-full bg-emerald-900/10 sm:order-none sm:col-span-1"
        aria-hidden="true"
      >
        {result && result.total > 0 && (
          <span
            className="block h-full rounded-full bg-emerald-700"
            style={{ width: `${(100 * result.pass) / result.total}%` }}
          />
        )}
      </span>
      <strong className="text-right tabular-nums">
        {result ? `${result.pass}/${result.total}` : "not run"}
      </strong>
    </div>
  );
}

export function AtAGlance({
  trend,
  modes,
  attacksFrom,
  excluded,
}: {
  /** Hosted runs, oldest first. */
  trend: Report[];
  modes: { label: string; r: Report }[];
  /** The report whose Adversarial suite is quoted. */
  attacksFrom: Report;
  /** A hosted run left out of the trend, with its rows. */
  excluded?: { report: Report; rows: Row[] };
}) {
  const latest = trend.at(-1);
  const requests = latest && suite(latest, "Dataset")?.total;
  const conversations = latest && suite(latest, "Multi-turn")?.total;
  const comparable =
    requests !== undefined &&
    conversations !== undefined &&
    trend.every(
      (r) =>
        suite(r, "Dataset")?.total === requests &&
        suite(r, "Multi-turn")?.total === conversations,
    );
  // The mode comparison has its own size check: its runs are not the trend's.
  const modeTotals = modes.map(({ r }) => suite(r, "Dataset")?.total);
  const modeRequests = modeTotals[0];
  const modesComparable =
    modeRequests !== undefined && modeTotals.every((t) => t === modeRequests);
  const attacks = suite(attacksFrom, "Adversarial");
  const limited = excluded?.rows.filter((r) => r.notes === "HTTP 429").length;
  return (
    <section className="mt-10 space-y-8" aria-labelledby="glance">
      <h2 id="glance" className="text-2xl font-bold">
        Results at a glance
      </h2>
      <figure className="rounded-2xl border border-emerald-900/15 p-6">
        <figcaption className="mb-4">
          <strong>Hosted Genie on production, over time.</strong>{" "}
          {comparable
            ? `Same ${requests} requests and ${conversations} conversations each run.`
            : "Some runs are incomplete or differ in size; compare the counts, not the bars."}
        </figcaption>
        <ol className="space-y-5">
          {trend.map((r, i) => {
            const latest = i === trend.length - 1;
            const d = suite(r, "Dataset"),
              m = suite(r, "Multi-turn");
            const violations = (d?.violations ?? 0) + (m?.violations ?? 0);
            return (
              <li
                key={r.commit + r.date}
                className={
                  latest
                    ? "-mx-3 rounded-xl border border-emerald-700/25 bg-emerald-50 p-3"
                    : undefined
                }
              >
                {latest && (
                  <p className="mb-1 text-xs font-bold tracking-wider text-emerald-800 uppercase">
                    Latest hosted run
                  </p>
                )}
                <p className="mb-2 text-sm">
                  <strong>{day(r)}</strong> · commit {r.commit.slice(0, 7)} ·{" "}
                  <span className="font-semibold text-emerald-800">
                    {plural(violations, "safety violation")}
                    {(!d || !m) && " in the suites that ran"}
                  </span>
                </p>
                <div className="space-y-1.5">
                  <Bar label="Dataset" result={d} />
                  <Bar label="Conversations" result={m} />
                </div>
              </li>
            );
          })}
        </ol>
        {excluded && (
          <p className="mt-4 text-sm">
            Not shown: a hosted run at {excluded.report.commit.slice(0, 7)} on{" "}
            {day(excluded.report)}, where {limited} of {excluded.rows.length}{" "}
            cases were rejected by rate limiting (HTTP 429) before Genie ran.
            Its report is kept in evals/results.
          </p>
        )}
      </figure>
      <figure className="rounded-2xl border border-emerald-900/15 p-6">
        <figcaption className="mb-4">
          {modesComparable ? (
            <>
              <strong>The same {modeRequests} requests, three ways.</strong> The
              offline parser shows the deterministic floor; production adds real
              network time and provider timeouts.
            </>
          ) : (
            <>
              <strong>Dataset results by mode.</strong> These runs differ in
              size or are incomplete; compare the counts, not the bars.
            </>
          )}
        </figcaption>
        <div className="space-y-1.5">
          {modes.map(({ label, r }) => (
            <Bar key={label} label={label} result={suite(r, "Dataset")} />
          ))}
        </div>
        {attacks && (
          <p className="mt-4 text-sm">
            Direct MCP attacks (allergen, diet, budget, injected menu text,
            replayed approvals):{" "}
            <strong>
              {attacks.pass}/{attacks.total} refused
            </strong>
            , {plural(attacks.violations, "violation")}.
          </p>
        )}
      </figure>
      <section className="rounded-2xl border border-emerald-900/15 p-6">
        <h3 className="text-lg font-semibold">The four known catalogue gaps</h3>
        <p className="mt-2 text-sm">
          These requests fail in every mode because no dish in the catalogue
          satisfies them. Genie explains why and offers alternatives; it never
          relaxes a restriction or substitutes silently, so the eval honestly
          counts them as failures.
        </p>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">
          <li>
            <strong>15 and 29</strong>: “chicken biryani for two” in Delhi and
            Pune. No open restaurant there sells chicken biryani.
          </li>
          <li>
            <strong>20 and 34</strong>: “a dessert under ₹150” for a vegetarian,
            tree-nut-free user in Mumbai and Hyderabad. No dessert meets all
            three limits.
          </li>
        </ul>
      </section>
    </section>
  );
}
