import Link from "next/link";
import { MapPin } from "lucide-react";
import { GenieMascot } from "./GenieMascot";
export type Account = {
  city: string;
  diet: string;
  budget: number | null;
  allergens: string[];
  addressLine: string;
  initial?: string;
};
export function AppShell({
  account,
  children,
}: {
  account: Account | null;
  children?: React.ReactNode;
}) {
  return (
    <header className="okHead">
      <Link href="/" className="logo">
        <GenieMascot size={36} />
        twiggy genie
      </Link>
      <nav className="row">
        {account && (
          <span className="pill location">
            <MapPin size={16} />
            {account.city} · {account.addressLine.split(",")[0]}
          </span>
        )}
        {children}
        <Link
          className={"pill dark " + (account ? "avatar" : "")}
          href="/settings/tokens"
          aria-label={account ? "Edit preferences" : "Sign in"}
        >
          {account ? account.initial || "Me" : "Sign in"}
        </Link>
      </nav>
    </header>
  );
}
