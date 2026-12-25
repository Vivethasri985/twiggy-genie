"use client";
import dynamic from "next/dynamic";
import { Landing } from "@/components/open-kitchen/Landing";
import type { Account } from "@/components/open-kitchen/AppShell";

const Workspace = dynamic(() => import("./Workspace"));

export default function Kitchen({
  account,
  children,
  endpoint,
}: {
  endpoint?: string;
  account: Account | null;
  children?: React.ReactNode;
}) {
  return account ? (
    <Workspace account={account} />
  ) : (
    <Landing endpoint={endpoint} hero={children} />
  );
}
