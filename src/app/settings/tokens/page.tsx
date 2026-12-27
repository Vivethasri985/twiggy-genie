"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CITIES } from "@/lib/cities";
type Token = { id: string; created: string };
type Profile = {
  city: string;
  diet: string;
  allergens: string[];
  addressLine: string;
  budget: number | null;
  lat: number;
  lng: number;
};
const field = "w-full rounded-xl border border-stone-300 bg-white p-3";
const action =
  "rounded-xl bg-emerald-900 px-5 py-3 font-semibold text-white disabled:opacity-50";
export default function Account() {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [tokens, setTokens] = useState<Token[]>([]);
  const [tokensOpen, showTokens] = useState(false);
  const [signup, setSignup] = useState(false);
  const [secret, setSecret] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(true);
  async function loadAccount() {
    const res = await fetch("/api/profile");
    if (!res.ok) throw Error("Unable to load profile.");
    const profile = await res.json();
    if (profile.signedIn === false) return { profile: null, tokens: [] };
    const list = await fetch("/api/tokens");
    if (!list.ok) throw Error("Unable to load tokens.");
    return { profile, tokens: await list.json() };
  }
  function showAccount(data: { profile: Profile | null; tokens: Token[] }) {
    setProfile(data.profile);
    setTokens(data.tokens);
  }
  const forTokens = () =>
    new URLSearchParams(window.location.search).get("tab") === "tokens";
  useEffect(() => {
    let active = true;
    loadAccount()
      .then((data) => {
        if (!active) return;
        showAccount(data);
        if (forTokens()) showTokens(true);
      })
      .catch(() => {
        if (active) setMessage("Could not load your account.");
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, []);
  async function submit(path: string, body: object, method = "POST") {
    setBusy(true);
    setMessage("");
    setSecret("");
    try {
      const res = await fetch("/api/" + path, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const value = await res.json();
      if (!res.ok)
        throw Error(value.message || value.error?.message || "Request failed");
      if (path === "tokens" && method === "POST") setSecret(value.token);
      if (path === "profile") setMessage("Saved. Your cart has been cleared.");
      // Sign-up already asked for the preferences, so go straight to Genie
      // (a typed draft is kept). "Get a token" stays here, on the tokens tab.
      if (path.startsWith("auth/") && !forTokens()) {
        router.push("/");
        router.refresh();
        return;
      }
      if (path.startsWith("auth/") || path === "profile") router.refresh();
      showAccount(await loadAccount());
      if (path.startsWith("auth/")) showTokens(true);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Request failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="secondary min-h-screen  text-stone-900 px-5 py-12">
      <div className="max-w-xl mx-auto space-y-6">
        <p className="text-sm font-bold tracking-widest text-emerald-900">
          <Link href="/" prefetch={false}>
            ← Back to Genie
          </Link>
        </p>
        <h1 className="text-4xl font-semibold tracking-tight">
          {profile
            ? "Your account"
            : signup
              ? "Create an account"
              : "Welcome back"}
        </h1>
        {message && <p role="status">{message}</p>}
        {profile && (
          <div className="row">
            <button
              className={"pill " + (!tokensOpen ? "dark" : "")}
              aria-pressed={!tokensOpen}
              onClick={() => showTokens(false)}
            >
              Preferences
            </button>
            <button
              className={"pill " + (tokensOpen ? "dark" : "")}
              aria-pressed={tokensOpen}
              onClick={() => showTokens(true)}
            >
              MCP tokens
            </button>
          </div>
        )}
        <form
          hidden={!!profile && tokensOpen}
          key={profile ? "account" : String(signup)}
          className="space-y-4 rounded-3xl bg-white p-6 shadow-sm"
          onSubmit={(e) => {
            e.preventDefault();
            const fields = new FormData(e.currentTarget);
            const { name, email, password, city, diet, address, budget } =
              Object.fromEntries(fields);
            const data = {
              city,
              diet,
              allergens: fields.getAll("allergens"),
              budget: budget ? Number(budget) : null,
              ...(address ? { address } : {}),
            };
            if (profile) void submit("profile", data, "PUT");
            else
              void submit(
                signup ? "auth/sign-up/email" : "auth/sign-in/email",
                signup
                  ? { email, password, name, profile: data }
                  : { email, password },
              );
          }}
        >
          {!profile && (
            <>
              {signup && (
                <label className="block">
                  Name
                  <input className={field} required name="name" />
                </label>
              )}
              <label className="block">
                Email
                <input className={field} required type="email" name="email" />
              </label>
              <label className="block">
                Password
                <input
                  className={field}
                  required
                  minLength={10}
                  type="password"
                  name="password"
                  aria-describedby="password-hint"
                />
                <span id="password-hint" className="text-sm">
                  At least 10 characters.
                </span>
              </label>
            </>
          )}
          {(signup || profile) && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <label>
                  City
                  <select
                    name="city"
                    defaultValue={profile?.city}
                    className={field}
                  >
                    {CITIES.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Diet
                  <select
                    name="diet"
                    defaultValue={profile?.diet}
                    className={field}
                  >
                    {(
                      [
                        ["veg", "Vegetarian"],
                        ["jain", "Jain"],
                        ["eggetarian", "Eggetarian"],
                        ["nonveg", "Non-vegetarian"],
                      ] as const
                    ).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <fieldset className="flex flex-wrap gap-3">
                <legend>Allergens to avoid</legend>
                {[
                  "dairy",
                  "gluten",
                  "soy",
                  "tree_nut",
                  "peanut",
                  "egg",
                  "shellfish",
                ].map((a) => (
                  <label key={a}>
                    <input
                      type="checkbox"
                      name="allergens"
                      defaultChecked={profile?.allergens.includes(a)}
                      value={a}
                    />{" "}
                    {a.replace("_", " ")}
                  </label>
                ))}
              </fieldset>
              <label className="block">
                Delivery address
                <input
                  name="address"
                  defaultValue={profile?.addressLine}
                  className={field}
                  placeholder="Optional"
                  aria-describedby="address-hint"
                />
              </label>
              <p id="address-hint" className="text-sm">
                Delivery times are estimated from your city centre, so no exact
                address is needed.
              </p>
              <label className="block">
                Default budget (₹, optional)
                <input
                  type="number"
                  min="1"
                  name="budget"
                  defaultValue={profile?.budget ?? ""}
                  className={field}
                />
              </label>
            </>
          )}
          <button disabled={busy} className={action}>
            {profile
              ? "Save and clear cart"
              : signup
                ? "Create account"
                : "Sign in"}
          </button>
        </form>
        {profile ? (
          <section className="space-y-4">
            <div hidden={!tokensOpen} className="space-y-4">
              <h2 className="text-xl font-semibold">MCP access tokens</h2>
              <button
                className={action}
                disabled={busy}
                onClick={() => submit("tokens", {})}
              >
                Create token
              </button>
              {secret && (
                <p className="break-all bg-amber-100 p-4">
                  Copy now. This token is shown once. <code>{secret}</code>
                </p>
              )}
              {tokens.map((t) => (
                <div key={t.id} className="flex justify-between">
                  <span>
                    {new Date(t.created).toLocaleString()} · {t.id.slice(-6)}
                  </span>
                  <button
                    disabled={busy}
                    onClick={() => submit("tokens", { id: t.id }, "DELETE")}
                  >
                    Revoke
                  </button>
                </div>
              ))}
            </div>
            <button
              className="underline"
              disabled={busy}
              onClick={() => submit("auth/sign-out", {})}
            >
              Sign out
            </button>
          </section>
        ) : (
          <button className="underline" onClick={() => setSignup(!signup)}>
            {signup ? "Already registered? Sign in" : "Create an account"}
          </button>
        )}
      </div>
    </main>
  );
}
