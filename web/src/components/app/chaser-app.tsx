"use client";

import { useMemo, useState } from "react";
import { useConnection } from "wagmi";
import { AppHeader, type AppTab } from "@/components/app/app-header";
import { PoolTab } from "@/components/app/pool-tab";
import { PortfolioTab } from "@/components/app/portfolio-tab";
import { ProofTab } from "@/components/app/proof-tab";
import { useChaserData } from "@/hooks/use-chaser-data";
import type { NetworkConfig } from "@/lib/networks";

interface ChaserAppProps {
  network: NetworkConfig;
}

export function ChaserApp({ network }: ChaserAppProps) {
  const [activeTab, setActiveTab] = useState<AppTab>("pool");
  const connection = useConnection();
  const { state, destClient, refresh, registerSessionVault } =
    useChaserData(network);

  const connectedAddress =
    connection.status === "connected" && connection.address
      ? connection.address.toLowerCase()
      : null;

  const userVaults = useMemo(() => {
    if (!connectedAddress) return [];
    return state.vaults.filter(
      (v) => v.owner.toLowerCase() === connectedAddress
    );
  }, [connectedAddress, state.vaults]);

  const activeUserVaultCount = useMemo(
    () => userVaults.filter((v) => !v.closed).length,
    [userVaults]
  );

  // Show user's own active vault on the Pool chart first; fall back to first active on-chain vault
  const featuredVault = useMemo(() => {
    const ownActive = userVaults.find((v) => !v.closed);
    if (ownActive) return ownActive;
    return state.vaults.find((v) => !v.closed) ?? null;
  }, [state.vaults, userVaults]);

  return (
    <div
      className="min-h-screen w-full flex flex-col"
      style={{ backgroundColor: "var(--bg)" }}
    >
      <AppHeader
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        portfolioCount={activeUserVaultCount}
        network={network}
      />

      <main className="flex-1 flex flex-col min-w-0">
        {activeTab === "pool" && (
          <PoolTab
            network={network}
            state={state}
            destClient={destClient}
            featuredVault={featuredVault}
            userVaults={userVaults}
            onRefresh={refresh}
            onVaultCreated={registerSessionVault}
            onJumpToPortfolio={() => setActiveTab("portfolio")}
            onJumpToProof={() => setActiveTab("proof")}
          />
        )}

        {activeTab === "portfolio" && (
          <PortfolioTab
            network={network}
            state={state}
            destClient={destClient}
            userVaults={userVaults}
            onRefresh={refresh}
            onJumpToPool={() => setActiveTab("pool")}
          />
        )}

        {activeTab === "proof" && (
          <ProofTab
            network={network}
            onBackToPool={() => setActiveTab("pool")}
          />
        )}
      </main>
    </div>
  );
}
