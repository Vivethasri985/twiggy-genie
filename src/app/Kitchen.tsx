import { formatINR } from "@/lib/ui/currency";
"use client";
import { Landing, Illustration } from "@/components/open-kitchen/Landing";
import { ConstraintBar } from "@/components/open-kitchen/ConstraintBar";
import { Pass, ViewToggle } from "@/components/open-kitchen/Pass";
import { Tray, Sheet } from "@/components/open-kitchen/Tray";

import { useEffect, useRef, useState } from "react";
import { AppShell } from "@/components/open-kitchen/AppShell";
import { useKitchen } from "@/components/open-kitchen/useKitchen";
import { Composer } from "@/components/open-kitchen/Composer";
import { Thread } from "@/components/open-kitchen/Thread";
import type {Account} from "@/components/open-kitchen/AppShell";
export default function Kitchen({account, children, endpoint}: {endpoint?:string; account: Account | null; children?: React.ReactNode}) {
  const k = useKitchen(account),
    last = k.messages.at(-1);
  const [xray, setXray] = useState(false);
  const [sheet, setSheet] = useState<"review" | "pass" | null>(null);
  const open = () => setSheet("review");
  const dock = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = dock.current;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      el.parentElement?.style.setProperty("--dock-h", el.offsetHeight + "px");
    });
    observer.observe(el, {box: "border-box"});
    return () => observer.disconnect();
  }, [k.account]);
  const thread = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const area = thread.current;
    if (area) area.scrollTop = k.messages.length === 1 ? 0 : area.scrollHeight;
  }, [k.messages]);
  useEffect(() => {
    const v = window.visualViewport;
    if (!v) return;
    const sync = () =>
      document.documentElement.style.setProperty("--visual", v.height + "px");
    sync();
    v.addEventListener("resize", sync);
    return () => v.removeEventListener("resize", sync);
  }, []);
  if (!k.account) return <Landing k={k} endpoint={endpoint} hero={children} />;
  return (
    <main className="kitchen">
      <AppShell account={k.account}>
        {k.account && <ViewToggle xray={xray} toggle={setXray} />}
      </AppShell>
      <ConstraintBar k={k} />
      <div className="workspace">
        <section className="dialogue">
          <div className="thread" ref={thread}>
            {!last ? (
              <div className="hello">
                <Illustration listening={k.listening} />
                <h1>
                  What are you <em>craving today?</em>
                </h1>
                <p>Tell me your taste, budget and timing.</p>
                <div className="actions row">
                  {[
                    "Something spicy under ₹300 in 30 minutes",
                    "Show me two options",
                    "My usual",
                  ].map((s) => (
                    <button key={s} onClick={() => k.send(s)}>
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <Thread k={k} />
            )}
            {k.notice && <p role="alert">{k.notice}</p>}
          </div>
          <div className="dock" ref={dock}>
            {last && (
              <button
                className="strip between"
                onClick={() => setSheet("pass")}
              >
                The Pass · {last.steps.length} checks <b>View</b>
              </button>
            )}
            <button className="bar between" onClick={open}>
              Your tray · {k.cart?.item_count ?? 0}{" "}
              {k.cart?.item_count === 1 ? "item" : "items"} · {formatINR(k.cart?.total ?? 0)} <b>Review</b>
            </button>
            <Composer k={k} />
          </div>
        </section>
        <aside>
          {xray ? (
            <button className="collapseTray row between" onClick={open}>
              Tray · {k.cart?.item_count ?? 0}{" "}
              {k.cart?.item_count === 1 ? "item" : "items"}{" "}
              <b>{formatINR(k.cart?.total ?? 0)} · Review</b>
            </button>
          ) : (
            <Tray k={k} open={open} />
          )}
          <Pass
            k={k}
            expanded={xray}
            expand={() => {
              history.replaceState(history.state, "", "?view=xray");
              setXray(true);
            }}
          />
        </aside>
        {sheet === "pass" && (
          <Sheet title="MCP X-Ray" close={() => setSheet(null)}>
            <Pass k={k} expanded />
          </Sheet>
        )}
        {sheet === "review" && (
          <Sheet title="Review your order" close={() => setSheet(null)}>
            <Tray k={k} review open={open} close={() => setSheet(null)} />
          </Sheet>
        )}
      </div>
    </main>
  );
}
