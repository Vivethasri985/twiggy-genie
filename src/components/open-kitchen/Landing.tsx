import Link from "next/link";
import { ShieldCheck, ReceiptText, SlidersHorizontal } from "lucide-react";
import { AppShell } from "./AppShell";
import { GenieMascot } from "./GenieMascot";
import { Composer } from "./Composer";
import { useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
const subscribe = () => () => {};
const getDraft = () => sessionStorage.getItem("draft") ?? "";
export function Illustration({ listening }: { listening: boolean }) {
  return (
    <div className="art">
      <GenieMascot size={320} mood={listening ? "listening" : "idle"} />
      <svg
        className="orbit"
        viewBox="0 0 500 400"
        aria-hidden="true"
        stroke="var(--forest)"
        strokeWidth="3"
        strokeLinejoin="round"
        strokeLinecap="round"
        fill="none"
      >
        <g className="steam" stroke="#c78961">
          <path d="M230 63q-13-12 0-25t0-22" />
          <path d="M250 49q-13-12 0-25t0-22" />
          <path d="M270 63q-13-12 0-25t0-22" />
        </g>
        <g fill="var(--turmeric)" stroke="none" className="stars">
          <circle cx="397" cy="69" r="11" />
          <circle cx="420" cy="98" r="5" />
          <circle cx="115" cy="113" r="8" />
          <circle cx="373" cy="367" r="6" />
        </g>
        <g transform="translate(22 168) rotate(-24)">
          <path fill="#ffce76" d="M0 0h74q14 11 0 25H0Z" />
          <ellipse cy="12.5" rx="9" ry="12.5" fill="#e89544" />
          <path stroke="#c37127" d="M19 6h7m14 12h15m-27-3h2m24-9h9" />
        </g>
        <g transform="translate(406 145) rotate(18)">
          <path fill="#ef5736" d="M2 56Q42 47 37 12Q48 -6 58 11Q69 58 2 56Z" />
          <path
            fill="#78a459"
            d="M36 13Q38 -4 46 3L44 -7 50 -10 52 3Q61 5 60 15L49 10 45 16 42 11Z"
          />
        </g>
        <g transform="translate(48 301) rotate(-12)">
          <path fill="#729e51" d="M9 44Q0 6 58 0Q52 46 9 44Z" />
          <path d="M0 54L43 14M20 36V23M28 28H42" />
        </g>
        <g transform="translate(410 300) rotate(12)">
          <path fill="#ffcb71" d="M3 7q5-22 21-14q12-30 28 0q14-9 20 14Z" />
          <path fill="#e78047" d="M0 7h76Q38 87 0 7Z" />
          <path d="M8 20h59M28 39h21" />
        </g>
      </svg>
    </div>
  );
}
export function Landing({
  hero,
  endpoint,
}: {
  endpoint?: string;
  hero: React.ReactNode;
}) {
  const router = useRouter();
  const [listening, setListening] = useState(false);
  const [input, setInput] = useState<string>();
  const draft = useSyncExternalStore(subscribe, getDraft, () => "");
  function send(text: string) {
    if (!text.trim()) return;
    sessionStorage.setItem("draft", text.trim());
    router.push("/settings/tokens");
  }
  return (
    <main className="kitchen landing">
      <AppShell account={null}>
        <a
          href="#how"
          onClick={() => {
            // On tall screens the cards are already in view, so mark them
            // briefly to show where the link went (restart if clicked again).
            const how = document.getElementById("how");
            if (!how) return;
            how.classList.remove("here");
            void how.offsetWidth;
            how.classList.add("here");
          }}
        >
          How it works
        </a>
        <Link href="/playground">Attack Arena</Link>
        <Link href="/evals">Evaluations</Link>
        <Link href="#mcp">Use MCP</Link>
        <a
          href="https://github.com/Vivethasri985/twiggy-genie"
          target="_blank"
          rel="noopener noreferrer"
        >
          GitHub
          <span aria-hidden="true"> ↗</span>
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      </AppShell>
      <div className="landingBody">
        <section className="hero">
          <div>
            {hero}
            <Composer
              input={input ?? draft}
              setInput={setInput}
              setListening={setListening}
              send={send}
            />
            <div className="actions row">
              {[
                "A little heat under ₹300",
                "Paneer biryani for two",
                "Kuch meetha, 150 ke andar",
              ].map((s, i) => (
                <button
                  key={s}
                  onClick={() => {
                    setInput(
                      i ? s : "Something spicy under ₹300 in 30 minutes",
                    );
                    document.querySelector("input")?.focus();
                  }}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
          <Illustration listening={listening} />
        </section>
        <section id="how">
          {(
            [
              [
                SlidersHorizontal,
                "Tells you why",
                "Every pick comes with reasons from the menu itself. See diet, listed allergens, price and time.",
              ],
              [
                ReceiptText,
                "Shows its work",
                "Switch to MCP X-Ray to see each call Genie makes to Twiggy’s kitchen, as it happens.",
              ],
              [
                ShieldCheck,
                "Never orders without you",
                "Review every order before placing it. Orders over ₹2,000 need a second confirmation.",
              ],
            ] as const
          ).map(([Icon, heading, body]) => (
            <article key={String(heading)}>
              <Icon size={23} />
              <h2>{String(heading)}</h2>
              <p>{String(body)}</p>
            </article>
          ))}
        </section>
        <footer id="mcp">
          <div>
            <h2>Order from any MCP-compatible assistant</h2>
            <p>
              Built on the open Model Context Protocol. Tested with MCP
              Inspector and Claude Desktop.
            </p>
          </div>
          <code>{endpoint}</code>
          <Link href="/settings/tokens?tab=tokens" className="pill dark">
            Get a token
          </Link>
        </footer>
        <nav className="smallNav">
          <Link href="/playground">Attack Arena</Link>
          <Link href="/evals">Evaluations</Link>
          <a href="https://github.com/Vivethasri985/twiggy-genie">GitHub</a>
        </nav>
      </div>
    </main>
  );
}
