import { tracking } from "@/lib/genie/events";
import { session, rate } from "@/lib/access";
import { commerce } from "@/lib/commerce";
import { setTimeout as pause } from "node:timers/promises";
export const maxDuration = 60;
export async function GET(req: Request) {
  const user = await session(req).catch(() => null);
  if (!user) return new Response(null, { status: 401 });
  try {
    await rate("tracking:" + user, 8);
  } catch {
    return new Response(null, { status: 429 });
  }
  const order_id = new URL(req.url).searchParams.get("id");
  return new Response(
    new ReadableStream({
      async start(controller) {
        const encoder = new TextEncoder();
        const start = Date.now();
        try {
          while (!req.signal.aborted && Date.now() - start < 45000) {
            const data = await commerce(user, "track_order", { order_id });
            if (!("order" in data) || !data.order) break;
            const { status } = data.order;
            controller.enqueue(
              encoder.encode(
                "data: " +
                  JSON.stringify(
                    tracking.parse(JSON.parse(JSON.stringify(data.order))),
                  ) +
                  "\n\n",
              ),
            );
            if (["DELIVERED", "CANCELLED"].includes(status)) break;
            await pause(5000, undefined, { signal: req.signal });
          }
        } catch {
          if (!req.signal.aborted)
            controller.enqueue(
              encoder.encode("event: unavailable\ndata: {}\n\n"),
            );
        } finally {
          if (!req.signal.aborted) controller.close();
        }
      },
    }),
    {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "private, no-store, no-transform",
      },
    },
  );
}
