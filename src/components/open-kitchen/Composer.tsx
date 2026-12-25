import { useSyncExternalStore } from "react";
import { ArrowUp } from "lucide-react";
import { Dictate } from "@/app/voice";
const compact = "(width < 400px)";
function observeWidth(update: () => void) {
  const query = window.matchMedia(compact);
  query.addEventListener("change", update);
  return () => query.removeEventListener("change", update);
}
type ComposerProps = {
  input: string;
  setInput: (text: string) => void;
  setListening: (active: boolean) => void;
  send: (text: string) => void;
  busy?: boolean;
  loading?: boolean;
  signedIn?: boolean;
};
export function Composer({
  input,
  setInput,
  setListening,
  send,
  busy = false,
  loading = false,
  signedIn = false,
}: ComposerProps) {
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
        void send(input);
      }}
    >
      <input
        aria-label="Message Genie"
        placeholder={
          narrow
            ? "Ask Genie…"
            : signedIn
              ? "Ask Genie in English or Hinglish"
              : "Something spicy, veg, under ₹300 in 30 min"
        }
        maxLength={500}
        value={input}
        onChange={(e) => setInput(e.target.value)}
      />
      <Dictate onListening={setListening} disabled={busy} onDraft={setInput} />
      <button
        className="send"
        disabled={busy || loading}
        aria-label="Send message"
      >
        <ArrowUp size={22} />
      </button>
    </form>
  );
}
