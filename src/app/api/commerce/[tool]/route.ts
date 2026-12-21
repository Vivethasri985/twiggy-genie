import { bearer, rate, respond, session } from "@/lib/access";
import { commerce } from "@/lib/commerce";
export function POST(req: Request, ctx: { params: Promise<{ tool: string }> }) {
  return respond(async () => {
    const id = req.headers.has("authorization")
      ? await bearer(req.headers.get("authorization"))
      : await session(req);
    await rate("commerce:" + id, 120);
    return commerce(id, (await ctx.params).tool, await req.json());
  });
}
