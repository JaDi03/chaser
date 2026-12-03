"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowRight, ExternalLink } from "lucide-react";
import { useConnection } from "wagmi";
import { WalletButton } from "@/components/app/wallet-button";
import type { ChaserLiveState, LiveVaultData } from "@/hooks/use-chaser-data";
import {
  explorerAddressUrl,
  explorerTxUrl,
  shortenAddress,
  type NetworkConfig,
} from "@/lib/networks";
import { BACKTEST_SUMMARY, shortenHash } from "@/lib/proof";
import {
  formatPrice,
  formatTokenUnits,
  tickToPrice,
} from "@/lib/v4-math";

type BottomTab = "positions" | "rebalances" | "closed";

interface PoolBottomTabsProps {
  network: NetworkConfig;
  state: ChaserLiveState;
  userVaults: LiveVaultData[];
  onJumpToPortfolio: () => void;
  onJumpToProof: () => void;
}

function formatAge(seconds: number): string {
  if (seconds < 60) return `${Math.max(1, seconds)}s ago`;
  const mins = Math.floor(seconds / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `${hrs}h ${remMins}m ago` : `${hrs}h ago`;
}

export function PoolBottomTabs({
  network,
  state,
  userVaults,
  onJumpToPortfolio,
  onJumpToProof,
}: PoolBottomTabsProps) {
  const connection = useConnection();
  const isConnected =
    connection.status === "connected" && Boolean(connection.address);

  const [tab, setTab] = useState<BottomTab>("positions");
  const [onlyMineMoves, setOnlyMineMoves] = useState(false);
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));

  useEffect(() => {
    const id = window.setInterval(
      () => setNowSec(Math.floor(Date.now() / 1000)),
      15_000
    );
    return () => window.clearInterval(id);
  }, []);

  const currentTick = state.tick ?? 0;
  const dec0 = state.token0.decimals;
  const dec1 = state.token1.decimals;
  const sym0 = state.token0.symbol;
  const sym1 = state.token1.symbol;

  const activeUserVaults = useMemo(
    () => userVaults.filter((v) => !v.closed),
    [userVaults]
  );
  const closedUserVaults = useMemo(
    () => userVaults.filter((v) => v.closed),
    [userVaults]
  );

  const userVaultSet = useMemo(
    () => new Set(userVaults.map((v) => v.address.toLowerCase())),
    [userVaults]
  );

  const displayedMoves = useMemo(() => {
    if (!onlyMineMoves || !isConnected) return state.recentMoves;
    return state.recentMoves.filter((m) =>
      userVaultSet.has(m.vault.toLowerCase())
    );
  }, [isConnected, onlyMineMoves, state.recentMoves, userVaultSet]);

  return (
    <div
      className="flex-1 flex flex-col min-w-0"
      style={{ borderTop: "1px solid var(--border-soft)" }}
    >
      {/* Orca-Style Bottom Sub-Tabs Header */}
      <div
        className="flex flex-wrap items-center justify-between gap-3 px-4 lg:px-5 text-xs"
        style={{ borderBottom: "1px solid var(--border-soft)" }}
      >
        <div
          className="flex items-center gap-6"
          role="tablist"
          aria-label="Pool positions and rebalance history"
        >
          {(
            [
              {
                id: "positions",
                label: `Positions${isConnected ? ` (${activeUserVaults.length})` : ""}`,
              },
              {
                id: "rebalances",
                label: `Rebalances (${displayedMoves.length})`,
              },
              {
                id: "closed",
                label: `Closed${isConnected ? ` (${closedUserVaults.length})` : ""}`,
              },
            ] as const
          ).map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(item.id)}
                className="relative py-2.5 font-medium transition-colors cursor-pointer"
                style={{ color: active ? "var(--ink)" : "var(--muted)" }}
              >
                <span className="num">{item.label}</span>
                {active && (
                  <span
                    className="absolute inset-x-0 bottom-0 h-0.5"
                    style={{ backgroundColor: "var(--accent)" }}
                  />
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-3 py-1.5">
          {tab === "rebalances" && isConnected && (
            <button
              type="button"
              onClick={() => setOnlyMineMoves((v) => !v)}
              className="rounded px-2 py-0.5 font-mono text-[11px] transition-colors cursor-pointer"
              style={{
                backgroundColor: onlyMineMoves ? "var(--elev)" : "transparent",
                color: onlyMineMoves ? "var(--accent)" : "var(--muted)",
                border: "1px solid var(--border-soft)",
              }}
            >
              {onlyMineMoves ? "Mine only" : "All pool"}
            </button>
          )}

          <button
            type="button"
            onClick={onJumpToProof}
            className="inline-flex items-center gap-1.5 font-mono text-[11px] transition-colors hover:text-[var(--ink)] cursor-pointer"
            style={{ color: "var(--muted)" }}
          >
            <span
              className="h-1.5 w-1.5 rounded-full shrink-0"
              style={{ backgroundColor: "var(--ok)" }}
            />
            <span className="hidden sm:inline">
              Proof {BACKTEST_SUMMARY.totalNetUsd} ({BACKTEST_SUMMARY.totalVerifiedMoves} moves)
            </span>
            <span className="sm:hidden">Proof</span>
            <ArrowRight className="h-3 w-3" style={{ color: "var(--accent)" }} />
          </button>
        </div>
      </div>

      {/* Tab Panels */}
      <div className="flex-1 min-w-0">
        {tab === "positions" && (
          <>
            {!isConnected ? (
              <div className="flex flex-col items-center justify-center gap-3 px-4 py-10 text-center text-xs">
                <p style={{ color: "var(--muted)" }}>
                  Connect your wallet to create a Chaser position or manage active vaults.
                </p>
                <WalletButton
                  network={network}
                  labelWhenDisconnected="Connect wallet"
                  className="chaser-cta inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold cursor-pointer"
                />
              </div>
            ) : activeUserVaults.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 px-4 py-10 text-center text-xs">
                <div className="font-medium">No active positions in this pool</div>
                <p className="max-w-md" style={{ color: "var(--muted)" }}>
                  Deposit {sym0} + {sym1} in the Create Position panel on the right to open a self-rebalancing Uniswap v4 position.
                </p>
              </div>
            ) : (
              <div
                className="divide-y"
                style={{ borderColor: "var(--border-soft)" }}
              >
                {activeUserVaults.map((v) => {
                  const inRange =
                    currentTick >= v.tickLower && currentTick < v.tickUpper;
                  const vaultUrl = explorerAddressUrl(network.explorer, v.address);
                  const badge = v.paused
                    ? {
                        text: "Paused",
                        bg: "var(--warn-soft)",
                        color: "var(--warn)",
                      }
                    : inRange
                      ? {
                          text: "In range · earning",
                          bg: "var(--ok-soft)",
                          color: "var(--ok)",
                        }
                      : {
                          text: "Out of range",
                          bg: "var(--elev)",
                          color: "var(--muted)",
                        };

                  return (
                    <div
                      key={v.address}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 lg:px-5 py-3 text-xs"
                    >
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span className="font-semibold">
                          NFT #{v.tokenId.toString()}
                        </span>
                        {vaultUrl ? (
                          <a
                            href={vaultUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="chaser-link inline-flex items-center gap-1 font-mono"
                          >
                            <span>{shortenAddress(v.address)}</span>
                            <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                        ) : (
                          <span
                            className="font-mono"
                            style={{ color: "var(--muted)" }}
                          >
                            {shortenAddress(v.address)}
                          </span>
                        )}
                        <span
                          className="rounded-full px-2 py-0.5 text-[11px] font-medium"
                          style={{
                            backgroundColor: badge.bg,
                            color: badge.color,
                          }}
                        >
                          {badge.text}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 font-mono text-[11px]">
                        <span>
                          <span style={{ color: "var(--faint)" }}>Range </span>
                          {formatPrice(tickToPrice(v.tickLower, dec0, dec1))} -{" "}
                          {formatPrice(tickToPrice(v.tickUpper, dec0, dec1))}
                        </span>
                        <span>
                          <span style={{ color: "var(--faint)" }}>Bal </span>
                          {formatTokenUnits(v.amount0, dec0, 2)} {sym0} /{" "}
                          {formatTokenUnits(v.amount1, dec1, 2)} {sym1}
                        </span>
                        <span style={{ color: "var(--ok)" }}>
                          +{formatTokenUnits(v.fees0, dec0, 4)} {sym0} / +
                          {formatTokenUnits(v.fees1, dec1, 4)} {sym1}
                        </span>
                        <button
                          type="button"
                          onClick={onJumpToPortfolio}
                          className="chaser-link font-sans font-medium cursor-pointer"
                        >
                          Manage
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {tab === "rebalances" && (
          <>
            {displayedMoves.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 px-4 py-10 text-center text-xs">
                <div className="font-medium">
                  No Reactive rebalances in the last ~4 hours
                </div>
                <p className="max-w-md" style={{ color: "var(--muted)" }}>
                  Chaser moves positions with 0 swaps once price stays beyond the trigger line for {state.confirmSeconds} s.
                </p>
                <button
                  type="button"
                  onClick={onJumpToProof}
                  className="chaser-btn mt-1 rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer"
                >
                  View verified moves in Proof
                </button>
              </div>
            ) : (
              <div
                className="divide-y"
                style={{ borderColor: "var(--border-soft)" }}
              >
                {displayedMoves.map((m, idx) => {
                  const isMine =
                    isConnected && userVaultSet.has(m.vault.toLowerCase());
                  const isLatest = idx === 0;
                  const moveNumber = displayedMoves.length - idx;
                  const vaultUrl = explorerAddressUrl(network.explorer, m.vault);
                  const txUrl = explorerTxUrl(network.explorer, m.txHash);
                  const lo = formatPrice(tickToPrice(m.tickLower, dec0, dec1));
                  const hi = formatPrice(tickToPrice(m.tickUpper, dec0, dec1));

                  return (
                    <div
                      key={`${m.txHash}-${m.vault}`}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 lg:px-5 py-2.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                        <span
                          className="num inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold"
                          style={{
                            color: isLatest ? "var(--accent)" : "var(--warn)",
                          }}
                        >
                          <span
                            className="h-2 w-2 rounded-full shrink-0"
                            style={{
                              backgroundColor: isLatest
                                ? "var(--accent)"
                                : "var(--warn)",
                            }}
                          />
                          <span>#{moveNumber}</span>
                        </span>
                        <span
                          className="num font-mono text-[11px]"
                          style={{ color: "var(--muted)" }}
                        >
                          {formatAge(nowSec - m.timestampSec)}
                        </span>
                        <span
                          className="rounded px-1.5 py-0.5 font-mono text-[11px]"
                          style={{
                            backgroundColor: "var(--accent-soft)",
                            color: "var(--accent)",
                          }}
                        >
                          Moved · 0 swaps
                        </span>
                        {vaultUrl ? (
                          <a
                            href={vaultUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="chaser-link inline-flex items-center gap-1 font-mono"
                          >
                            <span>{shortenAddress(m.vault)}</span>
                            <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                        ) : (
                          <span className="font-mono">
                            {shortenAddress(m.vault)}
                          </span>
                        )}
                        {isMine && (
                          <span
                            className="rounded-full px-2 py-0.5 text-[10px] font-medium"
                            style={{
                              backgroundColor: "var(--ok-soft)",
                              color: "var(--ok)",
                            }}
                          >
                            Yours
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px]">
                        <span>
                          <span style={{ color: "var(--faint)" }}>
                            New range{" "}
                          </span>
                          {lo} - {hi} {sym1}
                        </span>
                        <span style={{ color: "var(--faint)" }}>
                          Block {m.blockNumber.toString()}
                        </span>
                        {txUrl ? (
                          <a
                            href={txUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="chaser-link inline-flex items-center gap-1"
                          >
                            <span>{shortenHash(m.txHash)}</span>
                            <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                        ) : (
                          <span>{shortenHash(m.txHash)}</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {tab === "closed" && (
          <>
            {!isConnected ? (
              <div className="flex flex-col items-center justify-center gap-2 px-4 py-10 text-center text-xs">
                <p style={{ color: "var(--muted)" }}>
                  Connect your wallet to see closed vaults from your Portfolio history.
                </p>
              </div>
            ) : closedUserVaults.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 px-4 py-10 text-center text-xs">
                <div className="font-medium">No closed positions</div>
                <p className="max-w-md" style={{ color: "var(--muted)" }}>
                  Withdrawn vaults appear here with their final range and wallet return status.
                </p>
              </div>
            ) : (
              <div
                className="divide-y"
                style={{ borderColor: "var(--border-soft)" }}
              >
                {closedUserVaults.map((v) => {
                  const vaultUrl = explorerAddressUrl(network.explorer, v.address);
                  return (
                    <div
                      key={v.address}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 lg:px-5 py-2.5 text-xs"
                    >
                      <div className="flex items-center gap-2.5">
                        {vaultUrl ? (
                          <a
                            href={vaultUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="chaser-link inline-flex items-center gap-1 font-mono"
                          >
                            <span>{shortenAddress(v.address)}</span>
                            <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                        ) : (
                          <span className="font-mono">
                            {shortenAddress(v.address)}
                          </span>
                        )}
                        <span
                          className="rounded-full px-2 py-0.5 text-[11px]"
                          style={{
                            backgroundColor: "var(--elev)",
                            color: "var(--muted)",
                          }}
                        >
                          Closed · withdrawn
                        </span>
                      </div>

                      <span
                        className="font-mono text-[11px]"
                        style={{ color: "var(--faint)" }}
                      >
                        Last range{" "}
                        {formatPrice(tickToPrice(v.tickLower, dec0, dec1))} -{" "}
                        {formatPrice(tickToPrice(v.tickUpper, dec0, dec1))}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
