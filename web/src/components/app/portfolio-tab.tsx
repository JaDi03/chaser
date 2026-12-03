"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink, Plus, X } from "lucide-react";
import type { Address, PublicClient } from "viem";
import { useConnection, useWriteContract } from "wagmi";
import { CHASER_VAULT_ABI } from "@/lib/abis";
import { formatChaserError } from "@/lib/errors";
import { waitForSuccess } from "@/lib/tx";
import {
  explorerAddressUrl,
  explorerTxUrl,
  shortenAddress,
  type NetworkConfig,
} from "@/lib/networks";
import { shortenHash } from "@/lib/proof";
import {
  formatPrice,
  formatTokenUnits,
  tickToPrice,
  tokenUnitsToNumber,
} from "@/lib/v4-math";
import { WalletButton } from "@/components/app/wallet-button";
import type { ChaserLiveState, LiveVaultData } from "@/hooks/use-chaser-data";

interface PortfolioTabProps {
  network: NetworkConfig;
  state: ChaserLiveState;
  destClient: PublicClient;
  userVaults: LiveVaultData[];
  onRefresh: () => Promise<void>;
  onJumpToPool: () => void;
}

type PortfolioFilter = "active" | "closed";

const MIN_PAUSE_INTERVAL_SEC = 600;

function formatCountdown(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

function formatLastMoveTime(unixSeconds: number): string {
  if (unixSeconds <= 0) return "Opened · no moves yet";
  const date = new Date(unixSeconds * 1000);
  return `Last move: ${date.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  })}`;
}

export function PortfolioTab({
  network,
  state,
  destClient,
  userVaults,
  onRefresh,
  onJumpToPool,
}: PortfolioTabProps) {
  const connection = useConnection();
  const writeContractMutation = useWriteContract();
  const isConnected =
    connection.status === "connected" && Boolean(connection.address);
  const wrongChain = isConnected && connection.chainId !== network.chainId;

  const connectionKey = `${connection.address ?? "none"}-${connection.chainId ?? 0}`;
  const [filter, setFilter] = useState<PortfolioFilter>("active");
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));
  const [flowUi, setFlowUi] = useState<{
    key: string;
    busyVault: { address: Address; label: string } | null;
    errorMsg: string | null;
    confirmWithdrawVault: LiveVaultData | null;
  }>({
    key: connectionKey,
    busyVault: null,
    errorMsg: null,
    confirmWithdrawVault: null,
  });

  const busyVault = flowUi.key === connectionKey ? flowUi.busyVault : null;
  const errorMsg = flowUi.key === connectionKey ? flowUi.errorMsg : null;
  const confirmWithdrawVault =
    flowUi.key === connectionKey ? flowUi.confirmWithdrawVault : null;

  const setBusyVault = (value: { address: Address; label: string } | null) =>
    setFlowUi((prev) => ({
      ...(prev.key === connectionKey
        ? prev
        : { busyVault: null, errorMsg: null, confirmWithdrawVault: null }),
      key: connectionKey,
      busyVault: value,
    }));
  const setErrorMsg = (value: string | null) =>
    setFlowUi((prev) => ({
      ...(prev.key === connectionKey
        ? prev
        : { busyVault: null, errorMsg: null, confirmWithdrawVault: null }),
      key: connectionKey,
      errorMsg: value,
    }));
  const setConfirmWithdrawVault = (value: LiveVaultData | null) =>
    setFlowUi((prev) => ({
      ...(prev.key === connectionKey
        ? prev
        : { busyVault: null, errorMsg: null, confirmWithdrawVault: null }),
      key: connectionKey,
      confirmWithdrawVault: value,
    }));

  const withdrawDialogRef = useRef<HTMLDialogElement | null>(null);
  const flowTokenRef = useRef(0);

  // Cancel any in-flight async flow if wallet account or network changes
  useEffect(() => {
    flowTokenRef.current += 1;
    withdrawDialogRef.current?.close();
  }, [connectionKey]);

  // 1s timer for MIN_PAUSE_INTERVAL countdowns
  useEffect(() => {
    const id = window.setInterval(
      () => setNowSec(Math.floor(Date.now() / 1000)),
      1000
    );
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const dialog = withdrawDialogRef.current;
    if (!dialog) return;
    if (confirmWithdrawVault) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [confirmWithdrawVault]);

  useEffect(() => {
    const dialog = withdrawDialogRef.current;
    if (!dialog) return;
    const onCancel = () =>
      setFlowUi((prev) => ({ ...prev, confirmWithdrawVault: null }));
    dialog.addEventListener("cancel", onCancel);
    return () => dialog.removeEventListener("cancel", onCancel);
  }, []);

  const currentTick = state.tick ?? 0;
  const dec0 = state.token0.decimals;
  const dec1 = state.token1.decimals;
  const sym0 = state.token0.symbol;
  const sym1 = state.token1.symbol;
  const curPrice = tickToPrice(currentTick, dec0, dec1);

  const activeUserVaults = useMemo(
    () => userVaults.filter((v) => !v.closed),
    [userVaults]
  );

  const closedUserVaults = useMemo(
    () => userVaults.filter((v) => v.closed),
    [userVaults]
  );

  const displayedVaults =
    filter === "active" ? activeUserVaults : closedUserVaults;

  const totals = useMemo(() => {
    let sumA0 = 0n;
    let sumA1 = 0n;
    let sumF0 = 0n;
    let sumF1 = 0n;
    let anyDebt = false;
    for (const v of activeUserVaults) {
      sumA0 += v.amount0;
      sumA1 += v.amount1;
      sumF0 += v.fees0;
      sumF1 += v.fees1;
      if (v.callbackDebt > 0n) anyDebt = true;
    }
    const totalInToken1 =
      tokenUnitsToNumber(sumA0 + sumF0, dec0) * curPrice +
      tokenUnitsToNumber(sumA1 + sumF1, dec1);
    const feesInToken1 =
      tokenUnitsToNumber(sumF0, dec0) * curPrice +
      tokenUnitsToNumber(sumF1, dec1);
    return {
      sumA0,
      sumA1,
      sumF0,
      sumF1,
      totalInToken1,
      feesInToken1,
      anyDebt,
    };
  }, [activeUserVaults, curPrice, dec0, dec1]);

  const handleTogglePause = async (vault: LiveVaultData) => {
    if (
      !isConnected ||
      !connection.address ||
      wrongChain ||
      vault.closed ||
      vault.owner.toLowerCase() !== connection.address.toLowerCase()
    ) {
      return;
    }

    const token = flowTokenRef.current;
    const nextPaused = !vault.paused;
    setErrorMsg(null);
    setBusyVault({
      address: vault.address,
      label: nextPaused ? "Pausing..." : "Resuming...",
    });

    try {
      await destClient.simulateContract({
        address: vault.address,
        abi: CHASER_VAULT_ABI,
        functionName: "setPaused",
        args: [nextPaused],
        account: connection.address,
      });
      if (flowTokenRef.current !== token) return;

      const hash = await writeContractMutation.mutateAsync({
        address: vault.address,
        abi: CHASER_VAULT_ABI,
        functionName: "setPaused",
        args: [nextPaused],
        chainId: network.chainId,
      });

      setBusyVault({
        address: vault.address,
        label: "Confirming...",
      });
      await waitForSuccess(destClient, hash);
      if (flowTokenRef.current !== token) return;

      await onRefresh();
    } catch (error) {
      if (flowTokenRef.current !== token) return;
      setErrorMsg(formatChaserError(error));
    } finally {
      if (flowTokenRef.current === token) {
        setBusyVault(null);
      }
    }
  };

  const handleConfirmWithdraw = async () => {
    const vault = confirmWithdrawVault;
    if (
      !vault ||
      !isConnected ||
      !connection.address ||
      wrongChain ||
      vault.closed ||
      vault.owner.toLowerCase() !== connection.address.toLowerCase()
    ) {
      return;
    }

    const token = flowTokenRef.current;
    setConfirmWithdrawVault(null);
    setErrorMsg(null);
    setBusyVault({
      address: vault.address,
      label: "Simulating withdraw...",
    });

    try {
      await destClient.simulateContract({
        address: vault.address,
        abi: CHASER_VAULT_ABI,
        functionName: "withdraw",
        args: [connection.address],
        account: connection.address,
      });
      if (flowTokenRef.current !== token) return;

      setBusyVault({
        address: vault.address,
        label: "Sending withdraw...",
      });
      const hash = await writeContractMutation.mutateAsync({
        address: vault.address,
        abi: CHASER_VAULT_ABI,
        functionName: "withdraw",
        args: [connection.address],
        chainId: network.chainId,
      });

      setBusyVault({
        address: vault.address,
        label: "Waiting for receipt...",
      });
      await waitForSuccess(destClient, hash);
      if (flowTokenRef.current !== token) return;

      await onRefresh();
    } catch (error) {
      if (flowTokenRef.current !== token) return;
      setErrorMsg(formatChaserError(error));
    } finally {
      if (flowTokenRef.current === token) {
        setBusyVault(null);
      }
    }
  };

  const allPaused =
    activeUserVaults.length > 0 && activeUserVaults.every((v) => v.paused);
  const reactiveStatusLabel = !isConnected
    ? "Disconnected"
    : activeUserVaults.length === 0
      ? "No active vaults"
      : allPaused
        ? "Paused"
        : totals.anyDebt || (state.reactiveDebt !== null && state.reactiveDebt > 0n)
          ? "Debt warning"
          : "Active · 0 debt";

  return (
    <div className="flex-1 flex flex-col min-w-0">
      {/* Flat Full-Width Portfolio Header */}
      <div
        className="flex flex-wrap items-center justify-between gap-3 px-4 lg:px-6 py-4"
        style={{ borderBottom: "1px solid var(--border-soft)" }}
      >
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Your positions</h2>
          <p className="mt-0.5 text-xs" style={{ color: "var(--muted)" }}>
            Live balances read directly from your Chaser vaults and Uniswap v4 PositionManager. Withdraw works anytime, even if Reactive stops.
          </p>
        </div>

        <div className="flex items-center gap-2.5 text-xs">
          <span className="num font-mono" style={{ color: "var(--muted)" }}>
            {isConnected
              ? `${activeUserVaults.length} active ${activeUserVaults.length === 1 ? "vault" : "vaults"}`
              : "Wallet disconnected"}
          </span>
          <button
            type="button"
            onClick={onJumpToPool}
            className="chaser-cta inline-flex items-center gap-1 rounded-md px-3 py-1.5 font-semibold cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New deposit</span>
          </button>
        </div>
      </div>

      {/* Flat Hairline KPI Strip */}
      <div
        className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x text-xs"
        style={{
          borderBottom: "1px solid var(--border-soft)",
          borderColor: "var(--border-soft)",
        }}
      >
        <div className="px-4 lg:px-6 py-4">
          <div style={{ color: "var(--muted)" }}>Total active value</div>
          <div className="num mt-1 text-xl font-semibold">
            {isConnected
              ? `${totals.totalInToken1.toLocaleString("en-US", { maximumFractionDigits: 2 })} ${sym1}`
              : "--"}
          </div>
          <div className="num mt-0.5 font-mono" style={{ color: "var(--faint)" }}>
            {isConnected
              ? `${formatTokenUnits(totals.sumA0, dec0, 2)} ${sym0} · ${formatTokenUnits(totals.sumA1, dec1, 2)} ${sym1}`
              : "Connect wallet to read"}
          </div>
        </div>

        <div
          className="px-4 lg:px-6 py-4"
          style={{ borderColor: "var(--border-soft)" }}
        >
          <div style={{ color: "var(--muted)" }}>On-chain fees earned</div>
          <div
            className="num mt-1 text-xl font-semibold"
            style={{ color: isConnected ? "var(--ok)" : "var(--ink)" }}
          >
            {isConnected
              ? `+${totals.feesInToken1.toLocaleString("en-US", { maximumFractionDigits: 4 })} ${sym1}`
              : "--"}
          </div>
          <div className="num mt-0.5 font-mono" style={{ color: "var(--faint)" }}>
            {isConnected
              ? `+${formatTokenUnits(totals.sumF0, dec0, 4)} ${sym0} · +${formatTokenUnits(totals.sumF1, dec1, 4)} ${sym1}`
              : "Uncollected Uniswap v4 fees"}
          </div>
        </div>

        <div
          className="px-4 lg:px-6 py-4"
          style={{ borderColor: "var(--border-soft)" }}
        >
          <div style={{ color: "var(--muted)" }}>Reactive automation</div>
          <div className="mt-1 text-xl font-semibold">{reactiveStatusLabel}</div>
          <div className="mt-0.5" style={{ color: "var(--faint)" }}>
            Watched on {network.testnet ? "Reactive Lasna" : "Reactive Mainnet"} (15 s sync)
          </div>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="px-4 lg:px-6 py-2.5 text-xs"
          style={{
            backgroundColor: "var(--neg-soft)",
            color: "var(--neg)",
            borderBottom: "1px solid var(--border-soft)",
          }}
        >
          {errorMsg}
        </div>
      )}

      {/* Flat Orca-style Active / Closed Sub-Tab Bar */}
      {isConnected && (
        <div
          className="flex items-center gap-6 px-4 lg:px-6 text-xs"
          style={{ borderBottom: "1px solid var(--border-soft)" }}
          role="tablist"
          aria-label="Position status filter"
        >
          {(
            [
              { id: "active", label: `Active (${activeUserVaults.length})` },
              { id: "closed", label: `Closed (${closedUserVaults.length})` },
            ] as const
          ).map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(tab.id)}
                className="relative py-3 font-medium transition-colors cursor-pointer"
                style={{
                  color: active ? "var(--ink)" : "var(--muted)",
                }}
              >
                <span className="num">{tab.label}</span>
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
      )}

      {isConnected && state.historyScan.scanning && (
        <p
          className="px-4 lg:px-6 py-2 text-xs"
          style={{ color: "var(--muted)", borderBottom: "1px solid var(--border-soft)" }}
          role="status"
        >
          Scanning older blocks for your vaults ({Math.floor(state.historyScan.progress * 100)}%). A vault created
          a while ago may appear in a moment.
        </p>
      )}

      {/* Flat Vault Rows */}
      {!isConnected ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-4 py-16 text-center text-xs">
          <p className="max-w-md" style={{ color: "var(--muted)" }}>
            Connect your wallet to see your Chaser vaults, live Uniswap v4 balances, uncollected fees, and Pause/Withdraw controls.
          </p>
          <WalletButton
            network={network}
            labelWhenDisconnected="Connect wallet"
            className="chaser-cta inline-flex items-center gap-1.5 rounded-md px-4 py-2 font-semibold cursor-pointer"
          />
        </div>
      ) : displayedVaults.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-4 py-16 text-center text-xs">
          {filter === "active" ? (
            <>
              <div className="font-medium text-sm">
                No active Chaser vaults for this wallet
              </div>
              <p className="max-w-md" style={{ color: "var(--muted)" }}>
                Open a vault in the Pool tab (you can mint free testnet {sym0} &amp; {sym1} first).
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={onJumpToPool}
                  className="chaser-cta rounded-md px-4 py-2 font-semibold cursor-pointer"
                >
                  Go to Pool deposit
                </button>
                {closedUserVaults.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setFilter("closed")}
                    className="chaser-btn rounded-md px-4 py-2 font-medium cursor-pointer"
                  >
                    View {closedUserVaults.length} closed{" "}
                    {closedUserVaults.length === 1 ? "position" : "positions"}
                  </button>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="font-medium text-sm">
                No closed positions in history
              </div>
              <p className="max-w-md" style={{ color: "var(--muted)" }}>
                Withdrawn vaults from prior visits outside the configured network list are not indexed by Reactive&apos;s active set.
              </p>
            </>
          )}
        </div>
      ) : (
        <div className="divide-y" style={{ borderColor: "var(--border-soft)" }}>
          {displayedVaults.map((v, idx) => {
            const inRange =
              !v.closed && currentTick >= v.tickLower && currentTick < v.tickUpper;
            const vaultUrl = explorerAddressUrl(network.explorer, v.address);
            const vTotal =
              tokenUnitsToNumber(v.amount0 + v.fees0, dec0) * curPrice +
              tokenUnitsToNumber(v.amount1 + v.fees1, dec1);
            const vFees =
              tokenUnitsToNumber(v.fees0, dec0) * curPrice +
              tokenUnitsToNumber(v.fees1, dec1);

            const pauseRemainingSec =
              v.lastPauseChangeAt > 0
                ? Math.max(
                    0,
                    v.lastPauseChangeAt + MIN_PAUSE_INTERVAL_SEC - nowSec
                  )
                : 0;
            const isThisBusy =
              busyVault?.address.toLowerCase() === v.address.toLowerCase();
            const isAnyBusy = busyVault !== null;

            const badge = v.closed
              ? {
                  text: "Closed · withdrawn",
                  bg: "var(--elev)",
                  color: "var(--muted)",
                }
              : v.paused
                ? {
                    text: "Paused · manual only",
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
                      text:
                        currentTick >= v.tickUpper
                          ? `Out of range · 100% ${sym1}`
                          : `Out of range · 100% ${sym0}`,
                      bg: "var(--elev)",
                      color: "var(--muted)",
                    };

            const latestMove = v.moves[0];
            const latestMoveUrl = latestMove
              ? explorerTxUrl(network.explorer, latestMove.txHash)
              : null;

            return (
              <div
                key={v.address}
                className="px-4 lg:px-6 py-4 space-y-3"
                style={{ borderColor: "var(--border-soft)" }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2.5 text-xs">
                    <span className="text-sm font-semibold">
                      {sym0} / {sym1} Vault #{displayedVaults.length - idx}
                    </span>
                    {!v.closed && v.tokenId > 0n && (
                      <span
                        className="num rounded px-1.5 py-0.5 font-mono text-xs"
                        style={{
                          backgroundColor: "var(--tag-bg)",
                          color: "var(--muted)",
                        }}
                      >
                        NFT #{v.tokenId.toString()}
                      </span>
                    )}
                    {vaultUrl ? (
                      <a
                        href={vaultUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="chaser-link inline-flex items-center gap-1 font-mono"
                      >
                        <span>{shortenAddress(v.address)}</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : (
                      <span className="font-mono" style={{ color: "var(--muted)" }}>
                        {shortenAddress(v.address)}
                      </span>
                    )}
                    <span
                      className="rounded-full px-2 py-0.5 font-medium"
                      style={{
                        backgroundColor: badge.bg,
                        color: badge.color,
                      }}
                    >
                      {badge.text}
                    </span>
                    {!v.closed && (
                      <span style={{ color: "var(--muted)" }}>
                        Reactive:{" "}
                        {v.paused
                          ? "Paused"
                          : v.callbackDebt > 0n
                            ? "Callback debt detected"
                            : "Active · 0 debt"}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 text-xs">
                    {!v.closed ? (
                      <>
                        <button
                          type="button"
                          disabled={
                            isAnyBusy || wrongChain || pauseRemainingSec > 0
                          }
                          onClick={() => void handleTogglePause(v)}
                          className="chaser-btn rounded-md px-3 py-1.5 font-medium cursor-pointer"
                        >
                          {isThisBusy
                            ? busyVault.label
                            : pauseRemainingSec > 0
                              ? `Wait ${formatCountdown(pauseRemainingSec)}`
                              : v.paused
                                ? "Resume"
                                : "Pause"}
                        </button>
                        <button
                          type="button"
                          disabled={isAnyBusy || wrongChain}
                          onClick={() => setConfirmWithdrawVault(v)}
                          className="chaser-btn rounded-md px-3 py-1.5 font-medium cursor-pointer"
                        >
                          Withdraw all
                        </button>
                      </>
                    ) : (
                      <span style={{ color: "var(--faint)" }}>
                        Funds returned to wallet
                      </span>
                    )}
                  </div>
                </div>

                <div
                  className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2.5 text-xs"
                  style={{ borderTop: "1px solid var(--border-soft)" }}
                >
                  <div>
                    <div style={{ color: "var(--muted)" }}>Current position</div>
                    <div className="num mt-0.5 font-mono font-semibold">
                      {formatTokenUnits(v.amount0, dec0, 2)} {sym0} ·{" "}
                      {formatTokenUnits(v.amount1, dec1, 2)} {sym1}
                    </div>
                    <div
                      className="num mt-0.5 font-mono"
                      style={{ color: "var(--faint)" }}
                    >
                      ~{vTotal.toLocaleString("en-US", { maximumFractionDigits: 2 })}{" "}
                      {sym1}
                    </div>
                  </div>

                  <div>
                    <div style={{ color: "var(--muted)" }}>Fees earned</div>
                    <div
                      className="num mt-0.5 font-mono font-semibold"
                      style={{ color: "var(--ok)" }}
                    >
                      +{formatTokenUnits(v.fees0, dec0, 4)} {sym0} · +
                      {formatTokenUnits(v.fees1, dec1, 4)} {sym1}
                    </div>
                    <div
                      className="num mt-0.5 font-mono"
                      style={{ color: "var(--faint)" }}
                    >
                      ~+{vFees.toLocaleString("en-US", { maximumFractionDigits: 4 })}{" "}
                      {sym1}
                    </div>
                  </div>

                  <div>
                    <div style={{ color: "var(--muted)" }}>
                      Active earning range
                    </div>
                    <div className="num mt-0.5 font-mono font-semibold">
                      {formatPrice(tickToPrice(v.tickLower, dec0, dec1))} to{" "}
                      {formatPrice(tickToPrice(v.tickUpper, dec0, dec1))}
                    </div>
                    <div
                      className="num mt-0.5 font-mono"
                      style={{ color: "var(--faint)" }}
                    >
                      Triggers:{" "}
                      {formatPrice(
                        tickToPrice(v.tickLower - v.triggerTicks, dec0, dec1)
                      )}{" "}
                      /{" "}
                      {formatPrice(
                        tickToPrice(v.tickUpper + v.triggerTicks, dec0, dec1)
                      )}
                    </div>
                  </div>

                  <div>
                    <div style={{ color: "var(--muted)" }}>Reactive history</div>
                    <div className="num mt-0.5 font-semibold">
                      {v.moves.length} recent{" "}
                      {v.moves.length === 1 ? "move" : "moves"}
                    </div>
                    <div className="mt-0.5" style={{ color: "var(--faint)" }}>
                      {latestMove && latestMoveUrl ? (
                        <a
                          href={latestMoveUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="chaser-link inline-flex items-center gap-1 font-mono"
                        >
                          <span>{shortenHash(latestMove.txHash)}</span>
                          <ExternalLink className="h-2.5 w-2.5" />
                        </a>
                      ) : (
                        <span>
                          {v.closed
                            ? "Withdrawn to wallet"
                            : formatLastMoveTime(v.lastMoveAt)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Native <dialog> Confirmation Before Withdraw */}
      <dialog
        ref={withdrawDialogRef}
        onClick={(event) => {
          if (event.target === withdrawDialogRef.current) {
            setConfirmWithdrawVault(null);
          }
        }}
        className="m-auto w-[min(92vw,440px)] rounded-2xl bg-transparent p-0 text-left"
        aria-labelledby="withdraw-dialog-title"
      >
        {confirmWithdrawVault && (
          <div
            className="chaser-surface rounded-2xl p-5 space-y-4"
            style={{ color: "var(--ink)" }}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3
                  id="withdraw-dialog-title"
                  className="text-base font-semibold"
                >
                  Confirm full withdrawal
                </h3>
                <p className="mt-0.5 text-xs" style={{ color: "var(--muted)" }}>
                  This closes the vault permanently and returns all liquidity and accrued fees directly to your connected wallet.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfirmWithdrawVault(null)}
                className="chaser-btn flex h-8 w-8 items-center justify-center rounded-lg cursor-pointer"
                aria-label="Cancel withdrawal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="chaser-elev rounded-xl p-3 space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span style={{ color: "var(--muted)" }}>Vault</span>
                <span className="font-mono">
                  {shortenAddress(confirmWithdrawVault.address)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span style={{ color: "var(--muted)" }}>Recipient</span>
                <span className="font-mono">
                  {connection.address ? shortenAddress(connection.address) : "--"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span style={{ color: "var(--muted)" }}>Estimated return</span>
                <span className="num font-mono font-medium">
                  {formatTokenUnits(
                    confirmWithdrawVault.amount0 + confirmWithdrawVault.fees0,
                    dec0,
                    2
                  )}{" "}
                  {sym0} +{" "}
                  {formatTokenUnits(
                    confirmWithdrawVault.amount1 + confirmWithdrawVault.fees1,
                    dec1,
                    2
                  )}{" "}
                  {sym1}
                </span>
              </div>
            </div>

            <p className="text-xs leading-relaxed" style={{ color: "var(--faint)" }}>
              Note: the initial callback gas reserve deposited at the Reactive CallbackProxy is non-refundable.
            </p>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmWithdrawVault(null)}
                className="chaser-btn rounded-xl px-4 py-2 text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmWithdraw()}
                className="chaser-cta rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                Withdraw all
              </button>
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}
