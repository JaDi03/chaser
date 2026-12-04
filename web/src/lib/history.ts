import rawHistory from "@/generated/history.json";
import type { Address } from "viem";
import { NETWORKS, type NetworkConfig } from "@/lib/networks";

type VaultRow = [number, string, string];
type MoveRow = [number, string, number, number, string];
type PriceRow = [number, number, string];

interface HistoryFile {
  factory: string;
  poolId: string;
  fromBlock: number;
  toBlock: number;
  toBlockTimestamp: number;
  vaults: VaultRow[];
  moves: MoveRow[];
  prices: PriceRow[];
}

export interface CreatedVault {
  vault: Address;
  owner: Address;
  createdBlock: bigint;
}

export interface IndexedMove {
  vault: Address;
  tickLower: number;
  tickUpper: number;
  blockNumber: bigint;
  timestampSec: number;
  txHash: `0x${string}`;
}

export interface IndexedPrice {
  tick: number;
  blockNumber: bigint;
  timestampSec: number;
  volume1Raw: bigint;
}

export interface ChartHistory {
  toBlock: bigint;
  createdVaults: CreatedVault[];
  moves: IndexedMove[];
  prices: IndexedPrice[];
}

const HISTORY = rawHistory as unknown as Record<string, HistoryFile>;

// Moves and prices recorded since the factory was deployed, so the chart does not rescan the chain on every visit
export function getChartHistory(network: NetworkConfig): ChartHistory | null {
  const key = Object.keys(NETWORKS).find((k) => NETWORKS[k].chainId === network.chainId);
  const file = key ? HISTORY[key] : undefined;
  if (!file) return null;
  // Unichain produces one block per second, so a block's time follows from the cut-off block's timestamp
  const timeOf = (block: number) => file.toBlockTimestamp - (file.toBlock - block);
  return {
    toBlock: BigInt(file.toBlock),
    createdVaults: file.vaults.map(([block, vault, owner]) => ({
      vault: vault as Address,
      owner: owner as Address,
      createdBlock: BigInt(block),
    })),
    moves: file.moves.map(([block, vault, tickLower, tickUpper, txHash]) => ({
      vault: vault as Address,
      tickLower,
      tickUpper,
      blockNumber: BigInt(block),
      timestampSec: timeOf(block),
      txHash: txHash as `0x${string}`,
    })),
    prices: file.prices.map(([block, tick, volume1Raw]) => ({
      tick,
      blockNumber: BigInt(block),
      timestampSec: timeOf(block),
      volume1Raw: BigInt(volume1Raw),
    })),
  };
}
