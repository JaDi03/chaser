import type { Metadata } from "next";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { Web3Provider } from "@/components/app/web3-provider";

export const metadata: Metadata = {
  title: "Chaser App | Automated Uniswap v4 Liquidity",
  description:
    "Live Uniswap v4 pool monitor, non-custodial Chaser vaults automated by Reactive Network, and verified on-chain proof.",
};

export default async function AppLayout({ children }: { children: ReactNode }) {
  await connection();
  return <Web3Provider>{children}</Web3Provider>;
}
