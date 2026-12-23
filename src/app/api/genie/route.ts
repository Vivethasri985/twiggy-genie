import { GenieEvent } from "@/lib/genie/events";
import { session, rate } from "@/lib/access";
import { turn, request } from "@/lib/genie/turn";
export const maxDuration = 60;
export async function POST(req: Request) {
  const id = await session(req).catch(() => null);
  if (!id) return new Response(null, { status: 401 });
  const body = request.safeParse(await req.json().catch(() => null));
  if (!body.success) return new Response(null, { status: 400 });
  try {
    await rate("genie:" + id, 20);
  } catch {
    return new Response(null, { status: 429 });
  }
  return new Response(
    new ReadableStream({
      async start(controller) {
        const emit = (event: Record<string, unknown>) => {
          if (!req.signal.aborted)
            controller.enqueue(
              new TextEncoder().encode(
                JSON.stringify(GenieEvent.parse(event)) + "\n",
              ),
            );
        };
        try {
          await turn(id, body.data, emit);
        } catch {
          emit({
            text: "I couldn’t complete that request. Check your cart or track your latest order before retrying.",
          });
        } finally {
          if (!req.signal.aborted) controller.close();
        }
      },
    }),
    {
      headers: {
        "Content-Type": "application/x-ndjson",
        "Cache-Control": "no-store",
      },
    },
  );
}
