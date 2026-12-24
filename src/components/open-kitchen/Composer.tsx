import { useSyncExternalStore } from "react";
import { ArrowUp } from "lucide-react";
import { Dictate } from "@/app/voice";
import type { Kitchen } from "./useKitchen";
const compact = "(width < 400px)";
function observeWidth(update: () => void) {
  const query = window.matchMedia(compact);
  query.addEventListener("change", update);
  return () => query.removeEventListener("change", update);
}
export function Composer({ k }: { k: Kitchen }) {
  const narrow = useSyncExternalStore(
    observeWidth,
    () => window.matchMedia(compact).matches,
    () => false,
  );
  return (
    <form
      className="compose"
      onSubmit={(e) => {
        e.preventDefault();
        void k.send(k.input);
      }}
    >
      <input
        aria-label="Message Genie"
        placeholder={
          narrow
            ? "Ask Genie…"
            : k.account
              ? "Ask Genie in English or Hinglish"
              : "Something spicy, veg, under ₹300 in 30 min"
        }
        maxLength={500}
        value={k.input}
        onChange={(e) => k.setInput(e.target.value)}
      />
      <Dictate
        onListening={k.setListening}
        disabled={k.busy}
        onDraft={k.setInput}
      />
      <button
        className="send"
        disabled={k.busy || k.loading}
        aria-label="Send message"
      >
        <ArrowUp size={22} />
      </button>
    </form>
  );
}
