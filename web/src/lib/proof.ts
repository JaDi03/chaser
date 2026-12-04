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

export interface ReplayPeriod {
  label: "Rising" | "Falling" | "Swinging";
  dates: string;
  hypeUsd: string;
  moves: number;
  depositUsd: number;
  chaserUsd: number;
  leftAloneUsd: number;
}

// Source: backtest/replay/README.md and backtest/replay/fork/summary.json (Chaser's contracts with the testnet
// settings, deployed on a fork of Unichain mainnet, USDC/HYPE pool, 960-tick range; deposit valued at the start price,
// the rest at the end price)
export const FORK_REPLAY = {
  pool: "USDC/HYPE",
  network: "Unichain mainnet",
  widthTicks: 960,
  swaps: "507,443",
  liquidityChanges: "99,811",
  periods: [
    {
      label: "Rising",
      dates: "Aug 13 to 27, 2026",
      hypeUsd: "$56.00 to $82.23",
      moves: 3,
      depositUsd: 9832.32,
      chaserUsd: 10542.52,
      leftAloneUsd: 10091.45,
    },
    {
      label: "Falling",
      dates: "Nov 11 to 25, 2026",
      hypeUsd: "$73.44 to $57.05",
      moves: 2,
      depositUsd: 9848.09,
      chaserUsd: 9444.27,
      leftAloneUsd: 8094.66,
    },
    {
      label: "Swinging",
      dates: "Feb 21 to Mar 7, 2026",
      hypeUsd: "$30.33 to $31.01",
      moves: 2,
      depositUsd: 9987.94,
      chaserUsd: 9778.34,
      leftAloneUsd: 10558.57,
    },
  ] satisfies ReadonlyArray<ReplayPeriod>,
} as const;

// Reactive's fee for one react() per pool swap, measured on Lasna, at the REACT price of 2026-11-25
export const REACTIVE_COST_PER_SWAP = "$0.0000214";

// `forge test` on 2026-12-04; mutation runs of 2026-12-01 (Factory, Vault, Reactive)
export const VERIFICATION = {
  passingForgeTests: 126,
  killedMutants: 930,
  // every vault move of config/history/unichain-sepolia.json, counted up to block 69,486,317
  onchainMoves: 26,
} as const;

/** Gain or loss against the deposit, as "+710 (+7.2%)". */
export function versusDeposit(valueUsd: number, depositUsd: number): string {
  const diff = valueUsd - depositUsd;
  const sign = diff >= 0 ? "+" : "-";
  const usd = Math.round(Math.abs(diff)).toLocaleString("en-US");
  const pct = Math.abs((diff / depositUsd) * 100).toFixed(1);
  return `${sign}$${usd} (${sign}${pct}%)`;
}

/** What the automation added over the same position left alone, as "+$451". */
export function chaserAdds(chaserUsd: number, leftAloneUsd: number): string {
  const diff = chaserUsd - leftAloneUsd;
  return `${diff >= 0 ? "+" : "-"}$${Math.round(Math.abs(diff)).toLocaleString("en-US")}`;
}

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
