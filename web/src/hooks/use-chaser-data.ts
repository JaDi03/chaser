"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatLog, numberToHex, parseEventLogs, toEventSelector, type Address } from "viem";
import { useConnection } from "wagmi";
import {
  CHASER_FACTORY_ABI,
  CHASER_REACTIVE_ABI,
  CHASER_VAULT_ABI,
  ERC20_TEST_TOKEN_ABI,
  PAYABLE_DEBT_ABI,
  POOL_MANAGER_SWAP_EVENT,
  STATE_VIEW_ABI,
} from "@/lib/abis";
import { formatChaserError } from "@/lib/errors";
import { getChartHistory, type CreatedVault } from "@/lib/history";
import {
  applyPoll,
  createLogSyncState,
  fetchContiguous,
  loadLogCache,
  planPoll,
  saveLogCache,
  tailProgress,
  type BlockRange,
  type LogSyncState,
  type SyncLimits,
} from "@/lib/log-sync";
import type { NetworkConfig } from "@/lib/networks";
import {
  computeUncollectedFees,
  getAmountsForLiquidity,
  getSqrtPriceAtTick,
  tokenIdToSalt,
  tokenUnitsToNumber,
} from "@/lib/v4-math";
import {
  createDestinationPublicClient,
  createReactivePublicClient,
} from "@/lib/wagmi";

export interface VaultMoveRecord {
  vault: Address;
  tickLower: number;
  tickUpper: number;
  blockNumber: bigint;
  timestampSec: number;
  txHash: `0x${string}`;
}

export interface ReactiveWatchState {
  tickLower: number;
  tickUpper: number;
  pending: boolean;
  paused: boolean;
  beyondUp: boolean;
  beyondSince: number;
  pendingSince: number;
  slot: number;
}

export interface LiveVaultData {
  address: Address;
  owner: Address;
  tokenId: bigint;
  tickLower: number;
  tickUpper: number;
  triggerTicks: number;
  lastMoveAt: number;
  paused: boolean;
  closed: boolean;
  lastPauseChangeAt: number;
  callbackDebt: bigint;
  liquidity: bigint;
  amount0: bigint;
  amount1: bigint;
  fees0: bigint;
  fees1: bigint;
  watch: ReactiveWatchState | null;
  moves: VaultMoveRecord[];
  // unix seconds when the factory created the vault, 0 while its creation event is not loaded
  createdAt: number;
}

export interface PricePoint {
  tick: number;
  blockNumber: bigint;
  timestampSec: number;
  volume1: number;
}

export interface TokenMeta {
  address: Address;
  symbol: string;
  decimals: number;
}

export interface ChaserLiveState {
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  lastSyncedAt: number | null;
  blockNumber: bigint | null;
  sqrtPriceX96: bigint | null;
  tick: number | null;
  activeVaultCount: number;
  maxVaults: number;
  widthTicks: number;
  tickSpacing: number;
  reserveWei: bigint;
  minLiquidity: bigint;
  confirmSeconds: number;
  maxSlippageTicks: number;
  token0: TokenMeta;
  token1: TokenMeta;
  walletBal0: bigint;
  walletBal1: bigint;
  walletEth: bigint;
  factoryAllowance0: bigint;
  factoryAllowance1: bigint;
  swapperAllowance0: bigint;
  swapperAllowance1: bigint;
  reactivePaused: boolean;
  reactiveSubscribed: boolean;
  reactiveDebt: bigint | null;
  reactiveReachable: boolean;
  vaults: LiveVaultData[];
  priceHistory: PricePoint[];
  recentMoves: VaultMoveRecord[];
  // older blocks still being read behind the newest ones; progress from 0 to 1
  historyScan: { scanning: boolean; progress: number };
}

const POLL_INTERVAL_MS = 15_000;
const LOG_WINDOW_BLOCKS = 900n;
const INITIAL_LOG_RANGES = 16;
const MAX_OTHER_VAULTS = 40;
const LOG_CONCURRENCY = 4;
const LOG_SYNC_LIMITS: SyncLimits = {
  headRanges: INITIAL_LOG_RANGES,
  maxRanges: 16,
  minWindowBlocks: 100n,
  failuresBeforeSplit: 3,
  retryBaseMs: 15_000,
  retryMaxMs: 120_000,
};
const LOG_EVENTS_ABI = [POOL_MANAGER_SWAP_EVENT, CHASER_FACTORY_ABI[5], CHASER_FACTORY_ABI[6]] as const;
const SWAP_TOPIC = toEventSelector(POOL_MANAGER_SWAP_EVENT);
const CREATED_TOPIC = toEventSelector(CHASER_FACTORY_ABI[5]);
const MOVED_TOPIC = toEventSelector(CHASER_FACTORY_ABI[6]);

function browserStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}
const MAX_HISTORY_POINTS = 5000;

export function useChaserData(network: NetworkConfig) {
  const connection = useConnection();
  const userAddress =
    connection.status === "connected" && connection.address
      ? connection.address
      : undefined;

  const destClient = useMemo(
    () => createDestinationPublicClient(network),
    [network]
  );
  const reactiveClient = useMemo(
    () => createReactivePublicClient(network),
    [network]
  );

  const [sessionVaults, setSessionVaults] = useState<Address[]>([]);
  const historyRef = useRef<PricePoint[]>([]);
  const movesRef = useRef<VaultMoveRecord[]>([]);
  // which blocks are already read (newest first, then the gap behind); null until the first load
  const syncRef = useRef<LogSyncState | null>(null);
  // closed vaults never change again, so they are read once
  const closedVaultsRef = useRef(new Map<string, LiveVaultData>());
  // bumped on network change so a fetch started for the old network never writes
  const generationRef = useRef(0);
  // every vault the factory created for this pool, keyed by lowercase address, from the index and live logs
  const createdVaultsRef = useRef(new Map<string, CreatedVault>());
  const chartHistory = useMemo(() => getChartHistory(network), [network]);


  const pool = network.chaser.pool;
  const params = network.chaser.params;

  const [state, setState] = useState<ChaserLiveState>(() => ({
    loading: true,
    refreshing: false,
    error: null,
    lastSyncedAt: null,
    blockNumber: null,
    sqrtPriceX96: null,
    tick: null,
    activeVaultCount: 0,
    maxVaults: params?.maxVaults ?? 30,
    widthTicks: params?.widthTicks ?? 960,
    tickSpacing: params?.tickSpacing ?? 60,
    reserveWei: BigInt(params?.callbackReserveWei ?? "2000000000000000"),
    minLiquidity: BigInt(params?.minLiquidity ?? "1000000000000000000"),
    confirmSeconds: params?.confirmSeconds ?? 60,
    maxSlippageTicks: params?.maxSlippageTicks ?? params?.tickSpacing ?? 60,
    token0: {
      address: (pool?.token0 ?? "0x0000000000000000000000000000000000000000") as Address,
      symbol: "CTA",
      decimals: 18,
    },
    token1: {
      address: (pool?.token1 ?? "0x0000000000000000000000000000000000000000") as Address,
      symbol: "CTB",
      decimals: 18,
    },
    walletBal0: 0n,
    walletBal1: 0n,
    walletEth: 0n,
    factoryAllowance0: 0n,
    factoryAllowance1: 0n,
    swapperAllowance0: 0n,
    swapperAllowance1: 0n,
    reactivePaused: false,
    reactiveSubscribed: true,
    reactiveDebt: null,
    reactiveReachable: true,
    vaults: [],
    priceHistory: [],
    recentMoves: [],
    historyScan: { scanning: false, progress: 1 },
  }));

  const registerSessionVault = useCallback((vaultAddress: Address) => {
    setSessionVaults((prev) => {
      const lower = vaultAddress.toLowerCase();
      if (prev.some((v) => v.toLowerCase() === lower)) return prev;
      return [vaultAddress, ...prev];
    });
  }, []);

  const inFlightRef = useRef(false);

  useEffect(() => {
    generationRef.current += 1;
    inFlightRef.current = false;
    historyRef.current = [];
    movesRef.current = [];
    syncRef.current = null;
    createdVaultsRef.current = new Map();
    closedVaultsRef.current = new Map();
  }, [network]);

  const fetchAll = useCallback(
    async (isInitial = false) => {
      if (inFlightRef.current) return;
      if (!network.chaser.factory || !network.chaser.pool || !network.chaser.params) {
        return;
      }

      inFlightRef.current = true;
      const generation = generationRef.current;
      const stale = () => generation !== generationRef.current;
      setState((prev) => ({
        ...prev,
        loading: isInitial ? true : prev.loading,
        refreshing: !isInitial,
      }));

      try {
        const factoryAddr = network.chaser.factory as Address;
        const reactiveAddr = network.chaser.reactive as Address | null;
        const stateViewAddr = network.uniswap.stateView as Address;
        const posmAddr = network.uniswap.positionManager as Address;
        const poolManagerAddr = network.uniswap.poolManager as Address;
        const callbackProxyAddr = network.reactive.callbackProxy as Address;
        const systemContractAddr = network.reactive.systemContract as Address;
        const poolId = network.chaser.pool.poolId as `0x${string}`;
        const token0Addr = network.chaser.pool.token0 as Address;
        const token1Addr = network.chaser.pool.token1 as Address;
        const swapperAddr = network.chaser.pool.swapper as Address;

        // 1. Core destination chain state + Reactive status in parallel
        const coreContracts = [
          {
            address: stateViewAddr,
            abi: STATE_VIEW_ABI,
            functionName: "getSlot0" as const,
            args: [poolId] as const,
          },
          {
            address: factoryAddr,
            abi: CHASER_FACTORY_ABI,
            functionName: "activeVaults" as const,
            args: [poolId] as const,
          },
          {
            address: factoryAddr,
            abi: CHASER_FACTORY_ABI,
            functionName: "poolConfig" as const,
            args: [poolId] as const,
          },
          {
            address: token0Addr,
            abi: ERC20_TEST_TOKEN_ABI,
            functionName: "symbol" as const,
          },
          {
            address: token0Addr,
            abi: ERC20_TEST_TOKEN_ABI,
            functionName: "decimals" as const,
          },
          {
            address: token1Addr,
            abi: ERC20_TEST_TOKEN_ABI,
            functionName: "symbol" as const,
          },
          {
            address: token1Addr,
            abi: ERC20_TEST_TOKEN_ABI,
            functionName: "decimals" as const,
          },
          ...(userAddress
            ? [
                {
                  address: token0Addr,
                  abi: ERC20_TEST_TOKEN_ABI,
                  functionName: "balanceOf" as const,
                  args: [userAddress] as const,
                },
                {
                  address: token1Addr,
                  abi: ERC20_TEST_TOKEN_ABI,
                  functionName: "balanceOf" as const,
                  args: [userAddress] as const,
                },
                {
                  address: token0Addr,
                  abi: ERC20_TEST_TOKEN_ABI,
                  functionName: "allowance" as const,
                  args: [userAddress, factoryAddr] as const,
                },
                {
                  address: token1Addr,
                  abi: ERC20_TEST_TOKEN_ABI,
                  functionName: "allowance" as const,
                  args: [userAddress, factoryAddr] as const,
                },
                {
                  address: token0Addr,
                  abi: ERC20_TEST_TOKEN_ABI,
                  functionName: "allowance" as const,
                  args: [userAddress, swapperAddr] as const,
                },
                {
                  address: token1Addr,
                  abi: ERC20_TEST_TOKEN_ABI,
                  functionName: "allowance" as const,
                  args: [userAddress, swapperAddr] as const,
                },
              ]
            : []),
        ];

        const [
          blockNum,
          coreResults,
          ethBal,
          reactiveResults,
        ] = await Promise.all([
          destClient.getBlockNumber(),
          destClient.multicall({ contracts: coreContracts, allowFailure: true }),
          userAddress
            ? destClient.getBalance({ address: userAddress }).catch(() => 0n)
            : Promise.resolve(0n),
          reactiveAddr
            ? Promise.allSettled([
                reactiveClient.readContract({
                  address: reactiveAddr,
                  abi: CHASER_REACTIVE_ABI,
                  functionName: "activeVaults",
                }),
                reactiveClient.readContract({
                  address: reactiveAddr,
                  abi: CHASER_REACTIVE_ABI,
                  functionName: "paused",
                }),
                reactiveClient.readContract({
                  address: reactiveAddr,
                  abi: CHASER_REACTIVE_ABI,
                  functionName: "swapsSubscribed",
                }),
                reactiveClient.readContract({
                  address: systemContractAddr,
                  abi: PAYABLE_DEBT_ABI,
                  functionName: "debt",
                  args: [reactiveAddr],
                }),
              ])
            : Promise.resolve([]),
        ]);

        const slot0Res = coreResults[0];
        if (slot0Res?.status !== "success") {
          throw new Error("Unable to read live pool price from StateView.");
        }
        const [sqrtPriceX96, currentTickRaw] = slot0Res.result as readonly [
          bigint,
          number,
          number,
          number,
        ];
        const currentTick = Number(currentTickRaw);

        const activeVaultCount =
          coreResults[1]?.status === "success"
            ? Number(coreResults[1].result as bigint)
            : 0;

        const poolCfg =
          coreResults[2]?.status === "success"
            ? (coreResults[2].result as {
                key: { tickSpacing: number };
                widthTicks: number;
                maxVaults: bigint;
                reserveWei: bigint;
                minLiquidity: bigint;
              })
            : null;

        const sym0 =
          coreResults[3]?.status === "success"
            ? String(coreResults[3].result)
            : "CTA";
        const dec0 =
          coreResults[4]?.status === "success"
            ? Number(coreResults[4].result)
            : 18;
        const sym1 =
          coreResults[5]?.status === "success"
            ? String(coreResults[5].result)
            : "CTB";
        const dec1 =
          coreResults[6]?.status === "success"
            ? Number(coreResults[6].result)
            : 18;

        const walletBal0 =
          userAddress && coreResults[7]?.status === "success"
            ? (coreResults[7].result as bigint)
            : 0n;
        const walletBal1 =
          userAddress && coreResults[8]?.status === "success"
            ? (coreResults[8].result as bigint)
            : 0n;
        const factoryAllowance0 =
          userAddress && coreResults[9]?.status === "success"
            ? (coreResults[9].result as bigint)
            : 0n;
        const factoryAllowance1 =
          userAddress && coreResults[10]?.status === "success"
            ? (coreResults[10].result as bigint)
            : 0n;
        const swapperAllowance0 =
          userAddress && coreResults[11]?.status === "success"
            ? (coreResults[11].result as bigint)
            : 0n;
        const swapperAllowance1 =
          userAddress && coreResults[12]?.status === "success"
            ? (coreResults[12].result as bigint)
            : 0n;

        const reactiveVaultList: Address[] =
          reactiveResults[0]?.status === "fulfilled"
            ? ([...(reactiveResults[0].value as readonly Address[])] as Address[])
            : [];
        const reactiveReachable = reactiveResults[0]?.status === "fulfilled";
        const reactivePaused =
          reactiveResults[1]?.status === "fulfilled"
            ? Boolean(reactiveResults[1].value)
            : false;
        const reactiveSubscribed =
          reactiveResults[2]?.status === "fulfilled"
            ? Boolean(reactiveResults[2].value)
            : true;
        const reactiveDebt =
          reactiveResults[3]?.status === "fulfilled"
            ? (reactiveResults[3].value as bigint)
            : null;


        if (stale()) return;

        // 3. Logs: the newest blocks first, then the gap back to the index cut-off (<= 900 blocks per request,
        // under the RPC cap), one request per range for all three events
        const cacheKey = `chaser-logs-v2:${network.chainId}:${factoryAddr.toLowerCase()}:${poolId.toLowerCase()}`;
        const storage = browserStorage();
        if (syncRef.current === null) {
          let start: bigint;
          if (chartHistory) {
            historyRef.current = chartHistory.prices.map((p) => ({
              tick: p.tick,
              blockNumber: p.blockNumber,
              timestampSec: p.timestampSec,
              volume1: tokenUnitsToNumber(p.volume1Raw, dec1),
            }));
            movesRef.current = [...chartHistory.moves].reverse();
            for (const created of chartHistory.createdVaults) {
              createdVaultsRef.current.set(created.vault.toLowerCase(), created);
            }
            start = chartHistory.toBlock;
          } else {
            const initialSpan = BigInt(INITIAL_LOG_RANGES) * LOG_WINDOW_BLOCKS;
            start = blockNum > initialSpan ? blockNum - initialSpan : 0n;
          }
          let sync = createLogSyncState(start, LOG_WINDOW_BLOCKS);
          const cached = storage ? loadLogCache(storage, cacheKey, start) : null;
          if (cached) {
            sync = cached.state;
            for (const [vault, owner, createdBlock] of cached.vaults) {
              createdVaultsRef.current.set(vault.toLowerCase(), {
                vault: vault as Address,
                owner: owner as Address,
                createdBlock: BigInt(createdBlock),
              });
            }
            const knownMoves = new Set(movesRef.current.map((m) => `${m.txHash}-${m.vault.toLowerCase()}`));
            for (const [block, vault, tickLower, tickUpper, txHash, ts] of cached.moves) {
              if (knownMoves.has(`${txHash}-${vault.toLowerCase()}`)) continue;
              movesRef.current.push({
                vault: vault as Address,
                tickLower,
                tickUpper,
                blockNumber: BigInt(block),
                timestampSec: ts,
                txHash: txHash as `0x${string}`,
              });
            }
            movesRef.current.sort((a, b) => (a.blockNumber > b.blockNumber ? -1 : a.blockNumber < b.blockNumber ? 1 : 0));
            const byBlock = new Map(historyRef.current.map((p) => [p.blockNumber.toString(), p]));
            for (const [block, tick, volume1, ts] of cached.prices) {
              byBlock.set(String(block), { tick, blockNumber: BigInt(block), timestampSec: ts, volume1 });
            }
            historyRef.current = Array.from(byBlock.values()).sort((a, b) =>
              a.blockNumber < b.blockNumber ? -1 : a.blockNumber > b.blockNumber ? 1 : 0
            );
          }
          syncRef.current = sync;
        }

        const syncBefore = syncRef.current;
        const plan =
          Date.now() >= syncBefore.retryAt
            ? planPoll(syncBefore, blockNum, LOG_SYNC_LIMITS)
            : { head: [], tail: [], headFloor: syncBefore.headFloor ?? syncBefore.tailCursor + 1n };
        const poolManagerLc = poolManagerAddr.toLowerCase();
        const factoryLc = factoryAddr.toLowerCase();
        const fetchRange = async (range: BlockRange) => {
          const raw = await destClient.request({
            method: "eth_getLogs",
            params: [
              {
                address: [factoryAddr, poolManagerAddr],
                topics: [[CREATED_TOPIC, MOVED_TOPIC, SWAP_TOPIC], poolId],
                fromBlock: numberToHex(range.from),
                toBlock: numberToHex(range.to),
              },
            ],
          });
          return parseEventLogs({ abi: LOG_EVENTS_ABI, logs: raw.map((log) => formatLog(log)) });
        };
        const headRes = plan.head.length > 0 ? await fetchContiguous(plan.head, fetchRange, LOG_CONCURRENCY) : null;
        if (stale()) return;
        const tailRes = plan.tail.length > 0 ? await fetchContiguous(plan.tail, fetchRange, LOG_CONCURRENCY) : null;
        if (stale()) return;
        const syncAfter = applyPoll(syncBefore, plan, headRes, tailRes, Date.now(), LOG_SYNC_LIMITS);
        syncRef.current = syncAfter;

        const fetchedLogs = [...(headRes?.results ?? []), ...(tailRes?.results ?? [])].flat();
        type FetchedLog = (typeof fetchedLogs)[number];
        const swapLogs: Array<Extract<FetchedLog, { eventName: "Swap" }>> = [];
        const moveLogs: Array<Extract<FetchedLog, { eventName: "VaultMoved" }>> = [];
        for (const log of fetchedLogs) {
          const emitter = log.address.toLowerCase();
          if (log.eventName === "Swap") {
            if (emitter === poolManagerLc) swapLogs.push(log);
          } else if (emitter !== factoryLc) {
            continue;
          } else if (log.eventName === "VaultMoved") {
            moveLogs.push(log);
          } else if (
            log.eventName === "VaultCreated" &&
            log.args.vault &&
            log.args.owner &&
            log.blockNumber !== null
          ) {
            createdVaultsRef.current.set(log.args.vault.toLowerCase(), {
              vault: log.args.vault,
              owner: log.args.owner,
              createdBlock: log.blockNumber,
            });
          }
        }

        // 2b. Vaults to show: the wallet's own vaults from the factory's events always come first and are never cut;
        // the Reactive list and demo vaults only add other people's vaults for the pool view
        const ownVaults = new Map<string, Address>();
        const userLc = userAddress?.toLowerCase();
        for (const addr of sessionVaults) ownVaults.set(addr.toLowerCase(), addr);
        if (userLc) {
          for (const [key, created] of createdVaultsRef.current) {
            if (created.owner.toLowerCase() === userLc) ownVaults.set(key, created.vault);
          }
        }
        const otherVaults = new Map<string, Address>();
        for (const addr of [...reactiveVaultList, ...((network.chaser.demoVaults ?? []) as Address[])]) {
          const key = addr.toLowerCase();
          if (!ownVaults.has(key)) otherVaults.set(key, addr);
        }
        const discoveredVaults = [
          ...ownVaults.values(),
          ...Array.from(otherVaults.values()).slice(0, MAX_OTHER_VAULTS),
        ];

        const nowSec = Math.floor(Date.now() / 1000);
        const pointByBlock = new Map<string, PricePoint>();
        for (const pt of historyRef.current) {
          pointByBlock.set(pt.blockNumber.toString(), pt);
        }

        // Accumulate fresh chunk volumes separately so historical points are never double-counted
        const batchPoints = new Map<string, PricePoint>();
        {
          for (const log of swapLogs) {
            if (log.args.tick === undefined || log.blockNumber === null) continue;
            const key = log.blockNumber.toString();
            const blockDiff = Number(blockNum - log.blockNumber);
            const approxTs = Math.max(1, nowSec - Math.max(0, blockDiff));
            const rawAmt1 = log.args.amount1 ?? 0n;
            const absAmt1 = rawAmt1 < 0n ? -rawAmt1 : rawAmt1;
            const vol1 = tokenUnitsToNumber(absAmt1, dec1);
            const existing = batchPoints.get(key);
            batchPoints.set(key, {
              tick: Number(log.args.tick),
              blockNumber: log.blockNumber,
              timestampSec: existing?.timestampSec ?? approxTs,
              volume1: (existing?.volume1 ?? 0) + vol1,
            });
          }
        }
        for (const [key, pt] of batchPoints.entries()) {
          pointByBlock.set(key, pt);
        }
        const tipKey = blockNum.toString();
        if (!pointByBlock.has(tipKey)) {
          pointByBlock.set(tipKey, {
            tick: currentTick,
            blockNumber: blockNum,
            timestampSec: nowSec,
            volume1: 0,
          });
        }

        const combinedHistory = Array.from(pointByBlock.values()).sort((a, b) =>
          a.blockNumber === b.blockNumber
            ? a.timestampSec - b.timestampSec
            : a.blockNumber < b.blockNumber
              ? -1
              : 1
        );
        const trimmedHistory = combinedHistory.slice(-MAX_HISTORY_POINTS);
        historyRef.current = trimmedHistory;

        const moveMap = new Map<string, VaultMoveRecord>();
        for (const m of movesRef.current) {
          moveMap.set(`${m.txHash}-${m.vault.toLowerCase()}`, m);
        }
        {
          for (const log of moveLogs) {
            if (
              !log.args.vault ||
              log.args.tickLower === undefined ||
              log.args.tickUpper === undefined ||
              log.blockNumber === null ||
              !log.transactionHash
            ) {
              continue;
            }
            const blockDiff = Number(blockNum - log.blockNumber);
            const approxTs = Math.max(1, nowSec - Math.max(0, blockDiff));
            const rec: VaultMoveRecord = {
              vault: log.args.vault as Address,
              tickLower: Number(log.args.tickLower),
              tickUpper: Number(log.args.tickUpper),
              blockNumber: log.blockNumber,
              timestampSec: approxTs,
              txHash: log.transactionHash,
            };
            moveMap.set(`${rec.txHash}-${rec.vault.toLowerCase()}`, rec);
          }
        }
        const allMoves = Array.from(moveMap.values()).sort((a, b) =>
          a.blockNumber === b.blockNumber
            ? 0
            : a.blockNumber > b.blockNumber
              ? -1
              : 1
        );
        movesRef.current = allMoves.slice(0, 100);

        // 4. Multicall per-vault basic state
        const cachedClosed = discoveredVaults
          .map((v) => closedVaultsRef.current.get(v.toLowerCase()))
          .filter((v): v is LiveVaultData => v !== undefined);
        const vaultsToRead = discoveredVaults.filter((v) => !closedVaultsRef.current.has(v.toLowerCase()));
        let vaults: LiveVaultData[] = [];
        if (vaultsToRead.length > 0) {
          const FIELDS_PER_VAULT = 10;
          const vaultCalls = vaultsToRead.flatMap((v) => [
            { address: v, abi: CHASER_VAULT_ABI, functionName: "owner" as const },
            { address: v, abi: CHASER_VAULT_ABI, functionName: "tokenId" as const },
            { address: v, abi: CHASER_VAULT_ABI, functionName: "tickLower" as const },
            { address: v, abi: CHASER_VAULT_ABI, functionName: "tickUpper" as const },
            { address: v, abi: CHASER_VAULT_ABI, functionName: "triggerTicks" as const },
            { address: v, abi: CHASER_VAULT_ABI, functionName: "lastMoveAt" as const },
            { address: v, abi: CHASER_VAULT_ABI, functionName: "paused" as const },
            { address: v, abi: CHASER_VAULT_ABI, functionName: "closed" as const },
            {
              address: v,
              abi: CHASER_VAULT_ABI,
              functionName: "lastPauseChangeAt" as const,
            },
            {
              address: callbackProxyAddr,
              abi: PAYABLE_DEBT_ABI,
              functionName: "debt" as const,
              args: [v] as const,
            },
          ]);

          const vaultRes = await destClient.multicall({
            contracts: vaultCalls,
            allowFailure: true,
          });

          const parsedBasic: Array<{
            address: Address;
            owner: Address;
            tokenId: bigint;
            tickLower: number;
            tickUpper: number;
            triggerTicks: number;
            lastMoveAt: number;
            paused: boolean;
            closed: boolean;
            lastPauseChangeAt: number;
            callbackDebt: bigint;
          }> = [];

          if (stale()) return;
          for (let i = 0; i < vaultsToRead.length; i++) {
            const base = i * FIELDS_PER_VAULT;
            const ownerRes = vaultRes[base];
            if (ownerRes?.status !== "success") continue;
            parsedBasic.push({
              address: vaultsToRead[i],
              owner: ownerRes.result as Address,
              tokenId:
                vaultRes[base + 1]?.status === "success"
                  ? (vaultRes[base + 1].result as bigint)
                  : 0n,
              tickLower:
                vaultRes[base + 2]?.status === "success"
                  ? Number(vaultRes[base + 2].result)
                  : 0,
              tickUpper:
                vaultRes[base + 3]?.status === "success"
                  ? Number(vaultRes[base + 3].result)
                  : 0,
              triggerTicks:
                vaultRes[base + 4]?.status === "success"
                  ? Number(vaultRes[base + 4].result)
                  : network.chaser.params.widthTicks,
              lastMoveAt:
                vaultRes[base + 5]?.status === "success"
                  ? Number(vaultRes[base + 5].result as bigint)
                  : 0,
              paused:
                vaultRes[base + 6]?.status === "success"
                  ? Boolean(vaultRes[base + 6].result)
                  : false,
              closed:
                vaultRes[base + 7]?.status === "success"
                  ? Boolean(vaultRes[base + 7].result)
                  : false,
              lastPauseChangeAt:
                vaultRes[base + 8]?.status === "success"
                  ? Number(vaultRes[base + 8].result as bigint)
                  : 0,
              callbackDebt:
                vaultRes[base + 9]?.status === "success"
                  ? (vaultRes[base + 9].result as bigint)
                  : 0n,
            });
          }

          // 5. Multicall PositionManager/StateView liquidity + uncollected fees for open vaults
          const openVaults = parsedBasic.filter((v) => !v.closed && v.tokenId > 0n);
          const posMap = new Map<
            string,
            {
              liquidity: bigint;
              amount0: bigint;
              amount1: bigint;
              fees0: bigint;
              fees1: bigint;
            }
          >();
          const watchMap = new Map<string, ReactiveWatchState>();

          if (openVaults.length > 0) {
            const posCalls = openVaults.flatMap((v) => [
              {
                address: stateViewAddr,
                abi: STATE_VIEW_ABI,
                functionName: "getPositionInfo" as const,
                args: [
                  poolId,
                  posmAddr,
                  v.tickLower,
                  v.tickUpper,
                  tokenIdToSalt(v.tokenId),
                ] as const,
              },
              {
                address: stateViewAddr,
                abi: STATE_VIEW_ABI,
                functionName: "getFeeGrowthInside" as const,
                args: [poolId, v.tickLower, v.tickUpper] as const,
              },
            ]);

            const [posResults, watchResults] = await Promise.all([
              destClient.multicall({ contracts: posCalls, allowFailure: true }),
              reactiveAddr && reactiveReachable
                ? Promise.allSettled(
                    openVaults.map((v) =>
                      reactiveClient.readContract({
                        address: reactiveAddr,
                        abi: CHASER_REACTIVE_ABI,
                        functionName: "watchOf",
                        args: [v.address],
                      })
                    )
                  )
                : Promise.resolve([]),
            ]);

            for (let i = 0; i < openVaults.length; i++) {
              const v = openVaults[i];
              const infoRes = posResults[i * 2];
              const feeRes = posResults[i * 2 + 1];
              let liquidity = 0n;
              let amount0 = 0n;
              let amount1 = 0n;
              let fees0 = 0n;
              let fees1 = 0n;

              if (infoRes?.status === "success") {
                const [liq, feeLast0, feeLast1] = infoRes.result as readonly [
                  bigint,
                  bigint,
                  bigint,
                ];
                liquidity = liq;
                if (liquidity > 0n) {
                  const amounts = getAmountsForLiquidity(
                    sqrtPriceX96,
                    getSqrtPriceAtTick(v.tickLower),
                    getSqrtPriceAtTick(v.tickUpper),
                    liquidity
                  );
                  amount0 = amounts.amount0;
                  amount1 = amounts.amount1;
                }
                if (feeRes?.status === "success") {
                  const [feeIn0, feeIn1] = feeRes.result as readonly [
                    bigint,
                    bigint,
                  ];
                  const fees = computeUncollectedFees({
                    liquidity,
                    feeGrowthInside0X128: feeIn0,
                    feeGrowthInside0LastX128: feeLast0,
                    feeGrowthInside1X128: feeIn1,
                    feeGrowthInside1LastX128: feeLast1,
                  });
                  fees0 = fees.fees0;
                  fees1 = fees.fees1;
                }
              }

              posMap.set(v.address.toLowerCase(), {
                liquidity,
                amount0,
                amount1,
                fees0,
                fees1,
              });

              const wRes = watchResults[i];
              if (wRes?.status === "fulfilled") {
                const w = wRes.value as {
                  tickLower: number;
                  tickUpper: number;
                  pending: boolean;
                  paused: boolean;
                  beyondUp: boolean;
                  beyondSince: bigint;
                  pendingSince: bigint;
                  slot: number;
                };
                watchMap.set(v.address.toLowerCase(), {
                  tickLower: Number(w.tickLower),
                  tickUpper: Number(w.tickUpper),
                  pending: Boolean(w.pending),
                  paused: Boolean(w.paused),
                  beyondUp: Boolean(w.beyondUp),
                  beyondSince: Number(w.beyondSince),
                  pendingSince: Number(w.pendingSince),
                  slot: Number(w.slot),
                });
              }
            }
          }

          if (stale()) return;
          vaults = parsedBasic.map((v) => {
            const key = v.address.toLowerCase();
            const pos = posMap.get(key);
            const created = createdVaultsRef.current.get(key);
            return {
              ...v,
              // one block per second, the same estimate the swaps and moves use
              createdAt: created
                ? Math.max(1, nowSec - Math.max(0, Number(blockNum - created.createdBlock)))
                : 0,
              liquidity: pos?.liquidity ?? 0n,
              amount0: pos?.amount0 ?? 0n,
              amount1: pos?.amount1 ?? 0n,
              fees0: pos?.fees0 ?? 0n,
              fees1: pos?.fees1 ?? 0n,
              watch: watchMap.get(key) ?? null,
              moves: movesRef.current.filter(
                (m) => m.vault.toLowerCase() === key
              ),
            };
          });
        }

        for (const v of vaults) {
          if (v.closed) closedVaultsRef.current.set(v.address.toLowerCase(), v);
        }
        vaults = [...vaults, ...cachedClosed];

        if (storage && (plan.head.length > 0 || plan.tail.length > 0)) {
          saveLogCache(storage, cacheKey, {
            state: syncAfter,
            vaults: Array.from(createdVaultsRef.current.values()).map((c) => [
              c.vault,
              c.owner,
              Number(c.createdBlock),
            ]),
            moves: movesRef.current.map((m) => [
              Number(m.blockNumber),
              m.vault,
              m.tickLower,
              m.tickUpper,
              m.txHash,
              m.timestampSec,
            ]),
            prices: historyRef.current.map((p) => [Number(p.blockNumber), p.tick, p.volume1, p.timestampSec]),
          });
        }

        if (stale()) return;
        setState((prev) => ({
          ...prev,
          loading: false,
          refreshing: false,
          error: null,
          // still scanning while any read segment ends far below the tip, also when a first round failed outright
          historyScan: (() => {
            const behind = blockNum - syncAfter.tailCursor > 2n * LOG_WINDOW_BLOCKS;
            if (syncAfter.headFloor !== null) return { scanning: true, progress: tailProgress(syncAfter) };
            return { scanning: behind, progress: behind ? 0 : 1 };
          })(),
          lastSyncedAt: Date.now(),
          blockNumber: blockNum,
          sqrtPriceX96,
          tick: currentTick,
          activeVaultCount,
          maxVaults: poolCfg ? Number(poolCfg.maxVaults) : prev.maxVaults,
          widthTicks: poolCfg ? Number(poolCfg.widthTicks) : prev.widthTicks,
          tickSpacing: poolCfg ? Number(poolCfg.key.tickSpacing) : prev.tickSpacing,
          reserveWei: poolCfg ? poolCfg.reserveWei : prev.reserveWei,
          minLiquidity: poolCfg ? poolCfg.minLiquidity : prev.minLiquidity,
          confirmSeconds: network.chaser.params?.confirmSeconds ?? prev.confirmSeconds,
          maxSlippageTicks:
            network.chaser.params?.maxSlippageTicks ?? prev.maxSlippageTicks,
          token0: { address: token0Addr, symbol: sym0, decimals: dec0 },
          token1: { address: token1Addr, symbol: sym1, decimals: dec1 },
          walletBal0,
          walletBal1,
          walletEth: ethBal,
          factoryAllowance0,
          factoryAllowance1,
          swapperAllowance0,
          swapperAllowance1,
          reactivePaused,
          reactiveSubscribed,
          reactiveDebt,
          reactiveReachable,
          vaults,
          priceHistory: trimmedHistory,
          recentMoves: movesRef.current,
        }));
      } catch (error) {
        if (stale()) return;
        setState((prev) => ({
          ...prev,
          loading: false,
          refreshing: false,
          error: formatChaserError(error),
        }));
      } finally {
        if (!stale()) inFlightRef.current = false;
      }
    },
    [chartHistory, destClient, network, reactiveClient, sessionVaults, userAddress]
  );

  // Initial load & re-fetch when wallet address/chain/session vaults change
  useEffect(() => {
    void fetchAll(true);
  }, [fetchAll, connection.chainId]);

  // while older history is still being read, the next round starts as soon as one succeeds, not 15 s later;
  // a round whose logs failed sets retryAt, and the next one waits for it instead of hammering the RPC
  useEffect(() => {
    if (!state.historyScan.scanning) return;
    const wait = Math.max(0, (syncRef.current?.retryAt ?? 0) - Date.now());
    const timer = window.setTimeout(() => {
      if (document.visibilityState === "visible") void fetchAll(false);
    }, wait);
    return () => window.clearTimeout(timer);
  }, [fetchAll, state.historyScan.scanning, state.lastSyncedAt]);

  // 15 s polling ONLY when the tab is visible, plus instant refresh on tab focus
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void fetchAll(false);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void fetchAll(false);
      }
    }, POLL_INTERVAL_MS);

    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.clearInterval(timer);
    };
  }, [fetchAll]);

  return {
    state,
    destClient,
    refresh: () => fetchAll(false),
    registerSessionVault,
  };
}
