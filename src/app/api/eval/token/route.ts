import { evaluation, rate, respond } from "@/lib/access";
import { fail } from "@/lib/commerce/rules";
export function POST(req: Request) {
  return respond(async () => {
    if (process.env.EVAL_TOKEN_ENABLED !== "true") fail("NOT_FOUND");
    const ip = process.env.VERCEL
      ? req.headers.get("x-vercel-forwarded-for")?.split(",")[0].trim() ||
        req.headers.get("x-forwarded-for")?.split(",")[0].trim() ||
        "unknown"
      : "local";
    await rate("eval:" + ip, 300);
    return evaluation(await req.json());
  });
}
