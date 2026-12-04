"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Maximize2, RefreshCw } from "lucide-react";
import { type Address, type PublicClient } from "viem";
import { useConnection, useWriteContract } from "wagmi";
import {
  TradingViewChart,
  type ChartSeriesMode,
  type ChartTimeframe,
} from "@/components/app/tradingview-chart";
import {
  CHASER_VAULT_ABI,
  ERC20_TEST_TOKEN_ABI,
  POOL_SWAP_TEST_ABI,
} from "@/lib/abis";
import { formatChaserError } from "@/lib/errors";
import { waitForSuccess } from "@/lib/tx";
import type { NetworkConfig } from "@/lib/networks";
import {
  floorTick,
  formatPrice,
  formatTokenUnits,
  getAmountsForLiquidity,
  getSqrtPriceAtTick,
  maxUsableTick,
  minUsableTick,
  tickToPrice,
  tokenUnitsToNumber,
} from "@/lib/v4-math";
import type { ChaserLiveState, LiveVaultData } from "@/hooks/use-chaser-data";

interface PoolChartProps {
  network: NetworkConfig;
  state: ChaserLiveState;
  destClient: PublicClient;
  featuredVault: LiveVaultData | null;
  onRefresh: () => Promise<void>;
  onJumpToProof: () => void;
}

const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000" as Address;

export function PoolChart({
  network,
  state,
  destClient,
  featuredVault,
  onRefresh,
  onJumpToProof,
}: PoolChartProps) {
  const connection = useConnection();
  const writeContractMutation = useWriteContract();
  const isConnected =
    connection.status === "connected" && Boolean(connection.address);
  const wrongChain = isConnected && connection.chainId !== network.chainId;

  const [seriesMode, setSeriesMode] = useState<ChartSeriesMode>("candles");
  const [timeframeSec, setTimeframeSec] = useState<ChartTimeframe>(900);
  const [showDepth, setShowDepth] = useState(false);
  const [showVolume, setShowVolume] = useState(true);
  const [showRanges, setShowRanges] = useState(true);
  const [showRebalances, setShowRebalances] = useState(true);
  const [fitNonce, setFitNonce] = useState(0);
  const connectionKey = `${connection.address ?? "none"}-${connection.chainId ?? 0}`;
  const [swapUi, setSwapUi] = useState<{
    key: string;
    status: string | null;
    error: string | null;
    busy: boolean;
  }>({ key: connectionKey, status: null, error: null, busy: false });
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));

  const swapStatus = swapUi.key === connectionKey ? swapUi.status : null;
  const swapError = swapUi.key === connectionKey ? swapUi.error : null;
  const swapBusy = swapUi.key === connectionKey ? swapUi.busy : false;

  const setSwapStatus = (value: string | null) =>
    setSwapUi((prev) => ({
      ...(prev.key === connectionKey
        ? prev
        : { status: null, error: null, busy: false }),
      key: connectionKey,
      status: value,
    }));
  const setSwapError = (value: string | null) =>
    setSwapUi((prev) => ({
      ...(prev.key === connectionKey
        ? prev
        : { status: null, error: null, busy: false }),
      key: connectionKey,
      error: value,
    }));
  const setSwapBusy = (value: boolean) =>
    setSwapUi((prev) => ({
      ...(prev.key === connectionKey
        ? prev
        : { status: null, error: null, busy: false }),
      key: connectionKey,
      busy: value,
    }));

  const flowTokenRef = useRef(0);

  // Cancel any in-flight swap flow on wallet or chain switch
  useEffect(() => {
    flowTokenRef.current += 1;
  }, [connectionKey]);

  // Tick 1s clock while a trigger confirmation window is active
  const beyondSince = featuredVault?.watch?.beyondSince ?? 0;
  useEffect(() => {
    if (beyondSince <= 0) return;
    const id = window.setInterval(
      () => setNowSec(Math.floor(Date.now() / 1000)),
      1000
    );
    return () => window.clearInterval(id);
  }, [beyondSince]);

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
  const chartMoves = featuredVault ? featuredVault.moves : state.recentMoves;
  // a vault that never moved still holds the range it opened with, from the moment it was created
  const rangeOpenedAt = featuredVault ? featuredVault.lastMoveAt || featuredVault.createdAt : 0;
  const vaultCreatedAt = featuredVault?.createdAt ?? 0;

  // How many vaults moved in each block, so one reaction reads as one rebalance
  const vaultsMovedByBlock = useMemo(() => {
    const counts = new Map<string, number>();
    for (const m of state.recentMoves) {
      const key = m.blockNumber.toString();
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
  }, [state.recentMoves]);

  // The range the vault held before its oldest loaded move, read once from chain state one block earlier
  const oldestMove = featuredVault ? chartMoves[chartMoves.length - 1] : undefined;
  const preMoveKey =
    featuredVault && oldestMove
      ? `${featuredVault.address.toLowerCase()}-${oldestMove.blockNumber.toString()}`
      : null;
  const preMoveCacheRef = useRef(
    new Map<string, { tickLower: number; tickUpper: number }>()
  );
  const [preMoveRange, setPreMoveRange] = useState<{
    key: string;
    tickLower: number;
    tickUpper: number;
  } | null>(null);

  useEffect(() => {
    if (!preMoveKey || !featuredVault || !oldestMove) return;
    const cached = preMoveCacheRef.current.get(preMoveKey);
    if (cached) {
      setPreMoveRange({ key: preMoveKey, ...cached });
      return;
    }
    let cancelled = false;
    const blockNumber = oldestMove.blockNumber - 1n;
    Promise.all([
      destClient.readContract({
        address: featuredVault.address,
        abi: CHASER_VAULT_ABI,
        functionName: "tickLower",
        blockNumber,
      }),
      destClient.readContract({
        address: featuredVault.address,
        abi: CHASER_VAULT_ABI,
        functionName: "tickUpper",
        blockNumber,
      }),
    ])
      .then(([lower, upper]) => {
        const range = { tickLower: Number(lower), tickUpper: Number(upper) };
        preMoveCacheRef.current.set(preMoveKey, range);
        if (!cancelled) setPreMoveRange({ key: preMoveKey, ...range });
      })
      .catch(() => {
        // the chart keeps drawing from the first move when historical state is unavailable
      });
    return () => {
      cancelled = true;
    };
    // the key already encodes the vault and block that matter
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preMoveKey]);

  const rangeBeforeMoves =
    preMoveRange && preMoveRange.key === preMoveKey
      ? { tickLower: preMoveRange.tickLower, tickUpper: preMoveRange.tickUpper }
      : null;

  const loPrice = tickToPrice(rangeLo, dec0, dec1);
  const hiPrice = tickToPrice(rangeHi, dec0, dec1);
  const upTrigTick = rangeHi + triggerWidth;
  const dnTrigTick = rangeLo - triggerWidth;
  const upTrigPrice = tickToPrice(upTrigTick, dec0, dec1);
  const dnTrigPrice = tickToPrice(dnTrigTick, dec0, dec1);

  const inRange = currentTick >= rangeLo && currentTick < rangeHi;
  const movedUp = currentTick >= upTrigTick;
  const movedDown = currentTick < dnTrigTick;
  const triggered = movedUp || movedDown;

  const confirmRemainingSec =
    triggered && beyondSince > 0
      ? Math.max(0, beyondSince + state.confirmSeconds - nowSec)
      : null;
  const confirmWindowReady =
    triggered && (confirmRemainingSec === 0 || beyondSince === 0);

  const holdingSplit = useMemo(() => {
    if (featuredVault && featuredVault.liquidity > 0n && state.sqrtPriceX96) {
      const { amount0, amount1 } = getAmountsForLiquidity(
        state.sqrtPriceX96,
        getSqrtPriceAtTick(rangeLo),
        getSqrtPriceAtTick(rangeHi),
        featuredVault.liquidity
      );
      const v0 = tokenUnitsToNumber(amount0, dec0) * currentPrice;
      const v1 = tokenUnitsToNumber(amount1, dec1);
      const total = v0 + v1;
      if (total > 0) {
        const p0 = Math.round((v0 / total) * 100);
        return { p0, p1: 100 - p0 };
      }
    }
    if (currentTick < rangeLo) return { p0: 100, p1: 0 };
    if (currentTick >= rangeHi) return { p0: 0, p1: 100 };
    const frac = (rangeHi - currentTick) / Math.max(1, rangeHi - rangeLo);
    const p0 = Math.round(frac * 100);
    return { p0, p1: 100 - p0 };
  }, [
    currentPrice,
    currentTick,
    dec0,
    dec1,
    featuredVault,
    rangeHi,
    rangeLo,
    state.sqrtPriceX96,
  ]);

  // Real on-chain testnet demo swap via PoolSwapTest
  const executeTestnetSwap = async (targetTick: number, actionLabel: string) => {
    if (
      !network.testnet ||
      !network.chaser.pool?.swapper ||
      !network.chaser.params
    ) {
      return;
    }
    if (!isConnected || !connection.address || wrongChain) {
      setSwapError(
        "Connect your wallet on Unichain Sepolia first to run testnet swaps."
      );
      return;
    }
    if (state.tick === null) {
      setSwapError("Wait for live pool price to finish loading.");
      return;
    }

    const token = flowTokenRef.current;
    const zeroForOne = targetTick < state.tick;
    const clampedTarget = Math.max(
      minUsableTick(state.tickSpacing) + state.tickSpacing,
      Math.min(maxUsableTick(state.tickSpacing) - state.tickSpacing, targetTick)
    );
    const sqrtPriceLimitX96 = getSqrtPriceAtTick(clampedTarget);

    const tokenIn = zeroForOne ? state.token0 : state.token1;
    const balanceIn = zeroForOne ? state.walletBal0 : state.walletBal1;
    const currentAllowance = zeroForOne
      ? state.swapperAllowance0
      : state.swapperAllowance1;
    const defaultCap = 400n * 10n ** BigInt(tokenIn.decimals);
    const swapCap = balanceIn < defaultCap ? balanceIn : defaultCap;

    if (swapCap <= 0n) {
      setSwapError(
        `You need ${tokenIn.symbol} to swap. Click "Get ${sym0} & ${sym1}" in the Deposit panel first.`
      );
      return;
    }

    const swapperAddr = network.chaser.pool.swapper as Address;
    const poolKey = {
      currency0: state.token0.address,
      currency1: state.token1.address,
      fee: network.chaser.params.fee,
      tickSpacing: state.tickSpacing,
      hooks: ZERO_ADDRESS,
    } as const;

    setSwapBusy(true);
    setSwapError(null);

    try {
      if (currentAllowance < swapCap) {
        setSwapStatus(`Approving ${tokenIn.symbol} for swap...`);
        await destClient.simulateContract({
          address: tokenIn.address,
          abi: ERC20_TEST_TOKEN_ABI,
          functionName: "approve",
          args: [swapperAddr, swapCap],
          account: connection.address,
        });
        if (flowTokenRef.current !== token) return;
        const approveHash = await writeContractMutation.mutateAsync({
          address: tokenIn.address,
          abi: ERC20_TEST_TOKEN_ABI,
          functionName: "approve",
          args: [swapperAddr, swapCap],
          chainId: network.chainId,
        });
        setSwapStatus("Confirming approval...");
        await waitForSuccess(destClient, approveHash);
        if (flowTokenRef.current !== token) return;
      }

      const swapArgs = [
        poolKey,
        {
          zeroForOne,
          amountSpecified: -swapCap,
          sqrtPriceLimitX96,
        },
        {
          takeClaims: false,
          settleUsingBurn: false,
        },
        "0x",
      ] as const;

      setSwapStatus(`Simulating ${actionLabel}...`);
      await destClient.simulateContract({
        address: swapperAddr,
        abi: POOL_SWAP_TEST_ABI,
        functionName: "swap",
        args: swapArgs,
        account: connection.address,
      });
      if (flowTokenRef.current !== token) return;

      setSwapStatus(`Sending ${actionLabel}...`);
      const swapHash = await writeContractMutation.mutateAsync({
        address: swapperAddr,
        abi: POOL_SWAP_TEST_ABI,
        functionName: "swap",
        args: swapArgs,
        chainId: network.chainId,
      });

      setSwapStatus("Waiting for block receipt...");
      await waitForSuccess(destClient, swapHash);
      if (flowTokenRef.current !== token) return;

      setSwapStatus(`${actionLabel} confirmed on-chain.`);
      await onRefresh();
    } catch (error) {
      if (flowTokenRef.current !== token) return;
      setSwapStatus(null);
      setSwapError(formatChaserError(error));
    } finally {
      if (flowTokenRef.current === token) {
        setSwapBusy(false);
      }
    }
  };

  const statusHeadline = inRange
    ? `Earning fees inside range (${formatPrice(loPrice)} to ${formatPrice(hiPrice)})`
    : triggered
      ? confirmRemainingSec !== null && confirmRemainingSec > 0
        ? `Reactive trigger crossed (${formatPrice(movedUp ? upTrigPrice : dnTrigPrice)}). Confirming ${confirmRemainingSec} s.`
        : `Reactive trigger crossed (${formatPrice(movedUp ? upTrigPrice : dnTrigPrice)}). Next swap triggers move.`
      : `Out of range (${currentTick >= rangeHi ? `100% ${sym1}` : `100% ${sym0}`}), waiting out noise`;

  return (
    <div className="flex flex-col min-w-0">
      {/* Flat Orca-Style Chart Toolbar */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 px-4 lg:px-5 py-2 text-xs"
        style={{ borderBottom: "1px solid var(--border-soft)" }}
      >
        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
          {seriesMode === "candles" && (
            <div className="inline-flex items-center gap-0.5">
              {(
                [
                  { sec: 60, label: "1m" },
                  { sec: 300, label: "5m" },
                  { sec: 900, label: "15m" },
                  { sec: 3600, label: "1h" },
                ] as const
              ).map((tf) => (
                <button
                  key={tf.sec}
                  type="button"
                  onClick={() => setTimeframeSec(tf.sec)}
                  className="rounded px-1.5 py-1 font-mono text-xs transition-colors cursor-pointer"
                  style={{
                    backgroundColor:
                      timeframeSec === tf.sec ? "var(--elev)" : "transparent",
                    color:
                      timeframeSec === tf.sec ? "var(--accent)" : "var(--muted)",
                  }}
                >
                  {tf.label}
                </button>
              ))}
            </div>
          )}

          <div className="inline-flex items-center gap-1">
            {(
              [
                { id: "candles", label: "Candles" },
                { id: "area", label: "Line" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSeriesMode(opt.id)}
                className="rounded px-2 py-1 font-mono text-xs transition-colors cursor-pointer"
                style={{
                  backgroundColor:
                    seriesMode === opt.id ? "var(--elev)" : "transparent",
                  color: seriesMode === opt.id ? "var(--ink)" : "var(--muted)",
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {(
            [
              { label: "Ranges", checked: showRanges, set: setShowRanges },
              { label: "Rebalances", checked: showRebalances, set: setShowRebalances },
            ] as const
          ).map((layer) => (
            <label
              key={layer.label}
              className="inline-flex items-center gap-1.5 cursor-pointer select-none"
              style={{ color: layer.checked ? "var(--ink)" : "var(--muted)" }}
            >
              <input
                type="checkbox"
                checked={layer.checked}
                onChange={(e) => layer.set(e.target.checked)}
                className="accent-[var(--accent)]"
              />
              <span>{layer.label}</span>
            </label>
          ))}

          <label
            className="inline-flex items-center gap-1.5 cursor-pointer select-none"
            style={{ color: showDepth ? "var(--ink)" : "var(--muted)" }}
          >
            <input
              type="checkbox"
              checked={showDepth}
              onChange={(e) => setShowDepth(e.target.checked)}
              className="accent-[var(--accent)]"
            />
            <span>Liquidity Depth</span>
          </label>

          <label
            className="inline-flex items-center gap-1.5 cursor-pointer select-none"
            style={{ color: showVolume ? "var(--ink)" : "var(--muted)" }}
          >
            <input
              type="checkbox"
              checked={showVolume}
              onChange={(e) => setShowVolume(e.target.checked)}
              className="accent-[var(--accent)]"
            />
            <span>Volume</span>
          </label>

          <button
            type="button"
            onClick={() => void onRefresh()}
            disabled={state.refreshing}
            className="inline-flex items-center gap-1.5 font-mono text-xs transition-colors hover:text-[var(--ink)] cursor-pointer disabled:opacity-40"
            style={{ color: "var(--muted)" }}
          >
            <RefreshCw
              className={`h-3 w-3 ${state.refreshing ? "animate-spin" : ""}`}
            />
            <span>
              {state.refreshing
                ? "Syncing..."
                : state.blockNumber
                  ? `Block ${state.blockNumber.toString()}`
                  : "Refresh"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setFitNonce((n) => n + 1)}
            className="inline-flex items-center gap-1 font-mono text-xs transition-colors hover:text-[var(--ink)] cursor-pointer"
            style={{ color: "var(--muted)" }}
            title="Fit chart to data"
          >
            <Maximize2 className="h-3 w-3" />
            <span className="hidden sm:inline">Fit</span>
          </button>
        </div>

        {/* Testnet Demo Swaps Inline */}
        {network.testnet && network.chaser.pool?.swapper && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="hidden xl:inline" style={{ color: "var(--faint)" }}>
              Testnet swaps:
            </span>
            <button
              type="button"
              disabled={swapBusy || state.tick === null}
              onClick={() =>
                void executeTestnetSwap(currentTick + 300, "Swap up")
              }
              className="chaser-btn rounded px-2 py-1 text-xs font-medium cursor-pointer"
            >
              Swap ↑
            </button>
            <button
              type="button"
              disabled={swapBusy || state.tick === null}
              onClick={() =>
                void executeTestnetSwap(currentTick - 300, "Swap down")
              }
              className="chaser-btn rounded px-2 py-1 text-xs font-medium cursor-pointer"
            >
              Swap ↓
            </button>
            <button
              type="button"
              disabled={swapBusy || state.tick === null}
              onClick={() =>
                void executeTestnetSwap(upTrigTick + 120, "Cross upper trigger")
              }
              className="chaser-btn rounded px-2 py-1 text-xs font-medium cursor-pointer"
            >
              Cross upper
            </button>
            <button
              type="button"
              disabled={swapBusy || state.tick === null}
              onClick={() =>
                void executeTestnetSwap(dnTrigTick - 120, "Cross lower trigger")
              }
              className="chaser-btn rounded px-2 py-1 text-xs font-medium cursor-pointer"
            >
              Cross lower
            </button>
            <button
              type="button"
              disabled={swapBusy || !triggered || !confirmWindowReady}
              onClick={() =>
                void executeTestnetSwap(
                  movedUp ? currentTick + 60 : currentTick - 60,
                  "Reactive confirmation swap"
                )
              }
              className="chaser-cta rounded px-2.5 py-1 text-xs font-semibold cursor-pointer"
            >
              {confirmRemainingSec !== null && confirmRemainingSec > 0
                ? `Wait ${confirmRemainingSec} s`
                : `Confirm ${state.confirmSeconds} s`}
            </button>
          </div>
        )}
      </div>

      {/* Inline Swap Status / Error */}
      {(swapStatus || swapError) && (
        <div
          role={swapError ? "alert" : "status"}
          className="px-4 lg:px-5 py-1.5 font-mono text-xs"
          style={{
            backgroundColor: swapError ? "var(--neg-soft)" : "var(--accent-soft)",
            color: swapError ? "var(--neg)" : "var(--accent)",
            borderBottom: "1px solid var(--border-soft)",
          }}
        >
          {swapError ?? swapStatus}
        </div>
      )}

      {/* Compact Official TradingView Lightweight Charts Canvas */}
      <div className="relative h-[380px] lg:h-[clamp(440px,calc(100dvh_-_280px),620px)] w-full">
        {(state.loading || state.historyScan.scanning) && (
          <div
            role="status"
            className="absolute left-1/2 top-3 z-10 -translate-x-1/2 inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs"
            style={{
              backgroundColor: "var(--elev)",
              color: "var(--ink)",
              border: "1px solid var(--border-soft)",
            }}
          >
            <RefreshCw className="h-3 w-3 animate-spin" aria-hidden="true" />
            {state.loading
              ? "Loading pool history…"
              : `Loading pool history… ${Math.floor(state.historyScan.progress * 100)}%`}
          </div>
        )}
        <TradingViewChart
          history={state.priceHistory}
          currentTick={currentTick}
          decimals0={dec0}
          decimals1={dec1}
          sym1={sym1}
          tickSpacing={state.tickSpacing}
          rangeLo={rangeLo}
          rangeHi={rangeHi}
          upTrigTick={upTrigTick}
          dnTrigTick={dnTrigTick}
          inRange={inRange}
          movedUp={movedUp}
          movedDown={movedDown}
          showDepth={showDepth}
          showVolume={showVolume}
          showRanges={showRanges}
          showRebalances={showRebalances}
          timeframeSec={timeframeSec}
          fitNonce={fitNonce}
          vaults={state.vaults}
          moves={chartMoves}
          rangeBeforeMoves={rangeBeforeMoves}
          vaultsMovedByBlock={vaultsMovedByBlock}
          rangeOpenedAt={rangeOpenedAt}
          vaultCreatedAt={vaultCreatedAt}
          hasVault={featuredVault !== null}
          mode={seriesMode}
        />
      </div>

      {/* Flat Position & Legend Strip Under Chart */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 px-4 lg:px-5 py-2 text-xs"
        style={{
          borderTop: "1px solid var(--border-soft)",
          color: "var(--muted)",
        }}
      >
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 min-w-0">
          {featuredVault ? (
            <span className="inline-flex items-center gap-1.5 font-medium" style={{ color: "var(--ink)" }}>
              <span
                className="h-2 w-2 rounded-full shrink-0"
                style={{
                  backgroundColor: inRange
                    ? "var(--accent)"
                    : triggered
                      ? "var(--warn)"
                      : "var(--muted)",
                }}
              />
              <span className="truncate">{statusHeadline}</span>
            </span>
          ) : isConnected && state.loading ? (
            <span style={{ color: "var(--muted)" }}>Loading your vault…</span>
          ) : (
            <span style={{ color: "var(--muted)" }}>
              {isConnected
                ? "You have no vault on this pool yet. Create one to see your range here, or "
                : "Connect your wallet to see your vault here, or "}
              <button
                type="button"
                onClick={onJumpToProof}
                className="underline underline-offset-2"
                style={{ color: "var(--ink)" }}
              >
                see vaults moving on chain in Proof
              </button>
              .
            </span>
          )}

          {featuredVault && (
            <span className="font-mono text-xs" style={{ color: "var(--faint)" }}>
              Vault {featuredVault.address.slice(0, 6)}...
              {featuredVault.address.slice(-4)} (NFT #{featuredVault.tokenId.toString()}):{" "}
              {formatTokenUnits(featuredVault.amount0, dec0, 2)} {sym0} ·{" "}
              {formatTokenUnits(featuredVault.amount1, dec1, 2)} {sym1}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono">
          {featuredVault && (
            <span className="inline-flex items-center gap-1.5 font-sans">
              <span
                className="h-3 w-4 shrink-0 rounded-sm"
                style={{
                  background:
                    "linear-gradient(180deg, var(--band-in-top), var(--band-in-bot))",
                }}
              />
              <span>Your range</span>
            </span>
          )}
          <span className="inline-flex items-center gap-1.5 font-sans">
            <span aria-hidden="true" style={{ color: "var(--faint)" }}>
              ▲ ▼
            </span>
            <span>Rebalance: range moved up / down</span>
          </span>
          <span className="inline-flex items-center gap-1.5 font-sans">
            <span aria-hidden="true" style={{ color: "var(--accent)" }}>
              ▲
            </span>
            <span>Latest</span>
          </span>
          {featuredVault && (
            <span>
              Holding: {holdingSplit.p0}% {sym0} / {holdingSplit.p1}% {sym1}
            </span>
          )}
          <span style={{ color: "var(--faint)" }}>15 s live sync</span>
        </div>
      </div>
    </div>
  );
}
