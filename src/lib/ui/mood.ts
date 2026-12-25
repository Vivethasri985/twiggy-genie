import type { Ticket } from "../genie/events";
export function mood({
  listening,
  busy,
  tickets,
  success,
  live,
}: {
  listening: boolean;
  busy: boolean;
  tickets: Ticket[];
  success: boolean;
  live: boolean;
}) {
  if (listening) return "listening";
  if (busy && tickets.some((t) => !("outcome" in t))) return "searching";
  if (busy) return "thinking";
  if (tickets.some((t) => "outcome" in t && t.outcome === "blocked"))
    return "guardrail";
  if (success) return "success";
  if (live) return "tracking";
  return "idle";
}
