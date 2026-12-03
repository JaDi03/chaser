export interface VerifiedLoopEntry {
  id: string;
  label: string;
  vaultCount: number;
  direction: "up" | "down";
  originSwapHash: string;
  reactiveLasnaHash: string | null;
  reactiveBlock: number;
  vaultMovedHash: string | null;
  vaultMovedLabel: string;
  newRangeTicks: string;
  latencyLabel: string;
  callbackGas: string;
}

export const BACKTEST_SUMMARY = {
  totalSwaps: "1,368,557",
  positionSizeUsd: "$10,000",
  totalNetUsd: "+$1,463",
  erc20OnlyNetUsd: "+$800",
  unichainRuns: 9,
  totalRuns: 11,
  worstVsHoldUsd: "$0",
  naiveChaseNetUsd: "-$785",
  measuredCostPerSwap: "$0.0000214",
  measuredSingleSwapGas: "79,592 gas",
  batchedFiveCallbacksGas: "186,614 gas",
  totalVerifiedMoves: 13,
  passingForgeTests: 126,
  killedMutants: 930,
} as const;

// Source: .context/factory-loops.md (Unichain Sepolia + Reactive Lasna verified on-chain runs)
export const VERIFIED_ONCHAIN_LOOPS: ReadonlyArray<VerifiedLoopEntry> = [
  {
    id: "loop-1",
    label: "#1 (1 vault)",
    vaultCount: 1,
    direction: "up",
    originSwapHash:
      "0x418001646cea556a7fdf618764646fb1268fba879d38696c1b05428a1ac43542",
    reactiveLasnaHash: null,
    reactiveBlock: 9274538,
    vaultMovedHash:
      "0x07ee37d6b2bc73f1e1cfe16408455fde128a6ae88a9d4caf75aac03a4f249315",
    vaultMovedLabel: "0x07ee...9315",
    newRangeTicks: "1980..2940",
    latencyLabel: "+2 s",
    callbackGas: "367,275",
  },
  {
    id: "loop-2",
    label: "#2 (1 vault)",
    vaultCount: 1,
    direction: "down",
    originSwapHash:
      "0x4880ad4123eb5d3407ac3048353b2bb0cbddfb3e567f46229ec3c936c4695133",
    reactiveLasnaHash: null,
    reactiveBlock: 9275770,
    vaultMovedHash:
      "0xf93761a39677cc0f105bec1e6e643c552e0be2502db36fc006aeb656099ca6e7",
    vaultMovedLabel: "0xf937...a6e7",
    newRangeTicks: "900..1860",
    latencyLabel: "+3 blocks",
    callbackGas: "354,773",
  },
  {
    id: "loop-3",
    label: "#3 (1 vault)",
    vaultCount: 1,
    direction: "up",
    originSwapHash:
      "0xaf50eb1be32cf009c96987fd74041f5766822013f73e0b7a3c1ae8e58160c504",
    reactiveLasnaHash: null,
    reactiveBlock: 9275934,
    vaultMovedHash:
      "0x650d62c03c1be814b8665f8730e97882ff120034704306562c49387403e7ed57",
    vaultMovedLabel: "0x650d...ed57",
    newRangeTicks: "1920..2880",
    latencyLabel: "+2 s",
    callbackGas: "349,695",
  },
  {
    id: "batch-1",
    label: "#4-8 (5 vaults)",
    vaultCount: 5,
    direction: "up",
    originSwapHash:
      "0x4df9ba6118c349f30af8fa9e039e21b74130e941f33cb4bbbf7fee7f872ff082",
    reactiveLasnaHash:
      "0x6a4c74cdd9a4392684ef3877471f1e5ac19d28360a9d1e8dd98d37aa23fe6f30",
    reactiveBlock: 9276551,
    vaultMovedHash: null,
    vaultMovedLabel: "5 moves (blk 68821763-64)",
    newRangeTicks: "3420..4380",
    latencyLabel: "+3 to 4 s",
    callbackGas: "186,614 (Lasna)",
  },
  {
    id: "batch-2",
    label: "#9-13 (5 vaults)",
    vaultCount: 5,
    direction: "down",
    originSwapHash:
      "0x1ee4d5ad6e2d672529ad4a5c133fc0e6b5fab9e43120c96adc4994a9c9bcc8fc",
    reactiveLasnaHash:
      "0x64cc36c9def78373fb3bf1cfc37bdad9b9a71b4b34665f0603c42c731a95e348",
    reactiveBlock: 9276807,
    vaultMovedHash: null,
    vaultMovedLabel: "5 moves (blk 68822039-41)",
    newRangeTicks: "2340..3300",
    latencyLabel: "+2 to 4 s",
    callbackGas: "5 callbacks",
  },
];

export function shortenHash(hash: string): string {
  if (hash.length < 14) return hash;
  return `${hash.slice(0, 6)}...${hash.slice(-4)}`;
}
