import { randomUUID } from "node:crypto";
export const origin = process.env.EVAL_ORIGIN
  ? new URL(process.env.EVAL_ORIGIN).origin
  : "";
async function post(path: string, body: object, cookie = "") {
  const r = await fetch(origin + path, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(65000),
    headers: { origin, cookie, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!r.ok) {
    const e = new Error();
    e.name = "HTTP " + r.status;
    throw e;
  }
  return r;
}
export async function signup(profile: object) {
  const r = await post("/api/auth/sign-up/email", {
    profile,
    name: "Genie evaluation",
    email: "genie-eval-" + randomUUID() + "@example.com",
    password: randomUUID(),
  });
  const cookie = r.headers
    .getSetCookie()
    .map((x) => x.split(";")[0])
    .join("; ");
  if (!cookie) throw Error("Missing session");
  return cookie;
}
export async function remoteTurn(
  cookie: string,
  body: object,
  emit: (e: Record<string, unknown>) => void,
) {
  const r = await post("/api/genie", body, cookie);
  for (const line of (await r.text()).trim().split("\n"))
    emit(JSON.parse(line));
}
export async function signout(cookie: string) {
  await post("/api/auth/sign-out", {}, cookie);
}
