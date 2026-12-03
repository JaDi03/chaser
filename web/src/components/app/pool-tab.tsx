"use client";

import type { Address, PublicClient } from "viem";
import { PoolBottomTabs } from "@/components/app/pool-bottom-tabs";
import { PoolChart } from "@/components/app/pool-chart";
import { DepositPanel } from "@/components/app/deposit-panel";
import type { ChaserLiveState, LiveVaultData } from "@/hooks/use-chaser-data";
import { formatRangeHalfPercent, type NetworkConfig } from "@/lib/networks";
import { floorTick, formatPrice, tickToPrice } from "@/lib/v4-math";

interface PoolTabProps {
  network: NetworkConfig;
  state: ChaserLiveState;
  destClient: PublicClient;
  featuredVault: LiveVaultData | null;
  userVaults: LiveVaultData[];
  onRefresh: () => Promise<void>;
  onVaultCreated: (vaultAddress: Address) => void;
  onJumpToPortfolio: () => void;
  onJumpToProof: () => void;
}

export function PoolTab({
  network,
  state,
  destClient,
  featuredVault,
  userVaults,
  onRefresh,
  onVaultCreated,
  onJumpToPortfolio,
  onJumpToProof,
}: PoolTabProps) {
  const rangeHalfPct = formatRangeHalfPercent(state.widthTicks);
  const hasDebt = state.reactiveDebt !== null && state.reactiveDebt > 0n;
  const feePercent = network.chaser.params
    ? (network.chaser.params.fee / 10_000).toFixed(2)
    : "0.30";

  const currentTick = state.tick ?? 0;
  const dec0 = state.token0.decimals;
  const dec1 = state.token1.decimals;
  const sym0 = state.token0.symbol;
  const sym1 = state.token1.symbol;
  const currentPrice = tickToPrice(currentTick, dec0, dec1);

  const rangeLo = featuredVault
    ? featuredVault.tickLower
    : floorTick(currentTick, state.tickSpacing) - state.widthTicks / 2;
  const rangeHi = featuredVault
    ? featuredVault.tickUpper
    : rangeLo + state.widthTicks;
  const triggerWidth = featuredVault?.triggerTicks || state.widthTicks;
  const inRange = currentTick >= rangeLo && currentTick < rangeHi;
  const triggered =
    currentTick >= rangeHi + triggerWidth ||
    currentTick < rangeLo - triggerWidth;

  const statusPill = inRange
    ? { label: "In range", bg: "var(--accent-soft)", color: "var(--accent)" }
    : triggered
      ? {
          label: `Trigger crossed · ${state.confirmSeconds} s`,
          bg: "var(--warn-soft)",
          color: "var(--warn)",
        }
      : {
          label: "Out of range · waiting",
          bg: "var(--elev)",
          color: "var(--muted)",
        };

  const watcherBadge = !state.reactiveReachable
    ? { dot: "var(--warn)", text: "Lasna unreachable" }
    : state.reactivePaused
      ? { dot: "var(--warn)", text: "Paused" }
      : hasDebt
        ? { dot: "var(--warn)", text: "Debt warning" }
        : { dot: "var(--ok)", text: "Active · 0 debt" };

  return (
    <div className="flex-1 flex flex-col min-w-0">
      {/* Orca-style Full-Width Pool KPI Sub-Header Bar */}
      <div
        className="flex flex-wrap items-center justify-between gap-x-8 gap-y-2.5 px-4 lg:px-5 py-3"
        style={{ borderBottom: "1px solid var(--border-soft)" }}
      >
        <div className="flex items-center gap-2.5 flex-wrap">
          <h1 className="text-base sm:text-lg font-semibold tracking-tight">
            {sym0} / {sym1}
          </h1>
          <span
            className="rounded px-1.5 py-0.5 font-mono text-[11px]"
            style={{
              backgroundColor: "var(--elev)",
              color: "var(--muted)",
            }}
          >
            Uniswap v4 · {feePercent}%
          </span>
          <span
            className="num rounded-full px-2 py-0.5 text-[11px] font-medium"
            style={{
              backgroundColor: statusPill.bg,
              color: statusPill.color,
            }}
          >
            {statusPill.label}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-x-7 gap-y-2 text-xs">
          <div>
            <div className="text-[11px]" style={{ color: "var(--faint)" }}>
              Current Price
            </div>
            <div className="num font-mono font-semibold text-sm">
              {state.tick !== null ? formatPrice(currentPrice) : "..."}{" "}
              <span
                className="font-sans text-[11px] font-normal"
                style={{ color: "var(--muted)" }}
              >
                {sym1} per {sym0}
              </span>
            </div>
          </div>

          <div>
            <div className="text-[11px]" style={{ color: "var(--faint)" }}>
              Strategy
            </div>
            <div className="num font-mono font-medium text-sm">
              {rangeHalfPct}{" "}
              <span
                className="font-sans text-[11px] font-normal"
                style={{ color: "var(--muted)" }}
              >
                · 0 swaps
              </span>
            </div>
          </div>

          <div>
            <div className="text-[11px]" style={{ color: "var(--faint)" }}>
              Active Vaults
            </div>
            <div className="num font-mono font-medium text-sm">
              {state.activeVaultCount} / {state.maxVaults}
            </div>
          </div>

          <div>
            <div className="text-[11px]" style={{ color: "var(--faint)" }}>
              Reactive Watcher
            </div>
            <div className="inline-flex items-center gap-1.5 font-medium text-sm">
              <span
                className="h-2 w-2 rounded-full shrink-0"
                style={{ backgroundColor: watcherBadge.dot }}
              />
              <span>{watcherBadge.text}</span>
            </div>
          </div>
        </div>
      </div>

      {/* RPC Error Banner (flat full-width strip) */}
      {state.error && (
        <div
          role="alert"
          className="px-4 lg:px-5 py-2 text-xs"
          style={{
            backgroundColor: "var(--neg-soft)",
            color: "var(--neg)",
            borderBottom: "1px solid var(--border-soft)",
          }}
        >
          {state.error}
        </div>
      )}

      {/* Full-Bleed 2-Pane Split Workspace (Chart + Bottom Tabs left | Sticky Deposit Sidebar right) */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_396px] min-w-0">
        <div className="flex flex-col min-w-0">
          <PoolChart
            network={network}
            state={state}
            destClient={destClient}
            featuredVault={featuredVault}
            onRefresh={onRefresh}
          />

          <PoolBottomTabs
            network={network}
            state={state}
            userVaults={userVaults}
            onJumpToPortfolio={onJumpToPortfolio}
            onJumpToProof={onJumpToProof}
          />
        </div>

        {/* Flush Right Sidebar (Single vertical divider on desktop, horizontal on mobile) */}
        <div
          className="border-t lg:border-t-0 lg:border-l"
          style={{
            backgroundColor: "var(--surface)",
            borderColor: "var(--border-soft)",
          }}
        >
          <DepositPanel
            network={network}
            state={state}
            destClient={destClient}
            onRefresh={onRefresh}
            onVaultCreated={onVaultCreated}
            onJumpToPortfolio={onJumpToPortfolio}
          />
        </div>
      </div>
    </div>
  );
}
