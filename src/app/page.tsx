import Link from "next/link";
export default function Home() {
  return (
    <main className="min-h-screen grid place-items-center p-8">
      <div className="max-w-xl text-center space-y-3">
        <h1 className="text-4xl font-semibold tracking-tight">Twiggy Genie</h1>
        <p className="text-neutral-500">
          Order food from any AI assistant over MCP. The commerce API and MCP server are ready
          for testing. Genie chat is in development.
        </p>
        <Link className="underline" href="/settings/tokens">
          Sign in or create an account
        </Link>
      </div>
    </main>
  );
}
