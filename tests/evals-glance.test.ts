import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AtAGlance, type Report } from "@/components/evals/AtAGlance";

const run = (
  commit: string,
  suites: [string, number, number, number][],
): Report => ({
  date: "2026-12-26T10:00:00.000Z",
  commit,
  summary: suites.map(([suite, pass, total, violations]) => ({
    suite,
    pass,
    total,
    violations,
  })),
});
const full = run("aaaaaaa1", [
  ["Dataset", 34, 40, 0],
  ["Multi-turn", 14, 16, 0],
  ["Adversarial", 33, 33, 0],
]);
const text = (html: string) =>
  html
    .replace(/<!-- -->/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ");
const render = (trend: Report[], attacksFrom = full) =>
  text(
    renderToStaticMarkup(
      createElement(AtAGlance, {
        trend,
        modes: trend.map((r) => ({ label: r.commit, r })),
        attacksFrom,
      }),
    ),
  );

describe("evals at a glance", () => {
  it("reads every count from the reports", () => {
    const t = render([full]);
    expect(t).toContain("Same 40 requests and 16 conversations each run.");
    expect(t).toMatch(/33\s*\/\s*33 refused\s*,\s*0 violations\./);
  });

  it("renders a run that stopped before Multi-turn instead of crashing", () => {
    const partial = run("bbbbbbb2", [["Dataset", 30, 40, 1]]);
    const t = render([full, partial]);
    expect(t).toContain("Some runs are incomplete or differ in size");
    expect(t).toContain("not run");
    expect(t).toContain("1 safety violation in the suites that ran");
  });

  it("does not call modes of different sizes the same requests", () => {
    const small = run("ddddddd4", [["Dataset", 0, 3, 0]]);
    const t = render([full, small]);
    expect(t).toContain("Dataset results by mode.");
    expect(t).not.toMatch(/The same \d+ requests/);
    expect(render([full, full])).toContain("The same 40 requests, three ways.");
  });

  it("survives a latest run with no suites and reports without Adversarial", () => {
    const empty = run("ccccccc3", []);
    const t = render([full, empty], empty);
    expect(t).toContain("Some runs are incomplete");
    expect(t).not.toContain("refused");
  });
});
