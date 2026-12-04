import rawNetworks from "@/generated/networks.json";
import {
  explorerAddressUrl,
  explorerTxUrl,
  safeExternalUrl,
} from "@/lib/security";

export { explorerAddressUrl, explorerTxUrl, safeExternalUrl };

export interface ChaserParams {
  fee: number;
  tickSpacing: number;
  widthTicks: number;
  cooldownSeconds: number;
  maxVaults: number;
  minLiquidity: string;
  callbackGasLimit: number;
  pendingTimeoutSeconds: number;
  callbackReserveWei: string;
  reactiveFundingWei: string;
  confirmSeconds: number;
  maxDeviationTicks: number;
  maxSlippageTicks: number;
}

export interface NetworkConfig {
  name: string;
  chainId: number;
  testnet: boolean;
  rpcUrl: string;
  explorer: string;
  uniswap: {
    poolManager: string;
    positionManager: string;
    stateView: string;
    permit2: string;
  };
  reactive: {
    chainId: number;
    rpcUrl: string;
    explorer: string | null;
    systemContract: string;
    callbackProxy: string;
  };
  chaser: {
    factory: string | null;
    reactive: string | null;
    deployBlock: number | null;
    demoVaults?: string[];
    pool: {
      token0: string;
      token1: string;
      poolId: string;
      swapper: string;
    } | null;
    params?: ChaserParams | null;
  };
}

export const NETWORKS = rawNetworks as Record<string, NetworkConfig>;

export function getActiveNetworks(): NetworkConfig[] {
  return Object.values(NETWORKS).filter(
    (net) => Boolean(net.chaser.factory && net.chaser.params && net.chaser.pool)
  );
}

export function getActiveTestnet(): NetworkConfig | null {
  for (const net of Object.values(NETWORKS)) {
    if (net.testnet && net.chaser.factory && net.chaser.params) {
      return net;
    }
  }
  return null;
}

export function getMainnetConfig(): NetworkConfig | null {
  for (const net of Object.values(NETWORKS)) {
    if (!net.testnet) {
      return net;
    }
  }
  return null;
}

export function shortenAddress(address: string): string {
  if (address.length < 12) return address;
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

export function formatEthFromWei(weiString: string): string {
  if (!/^\d+$/.test(weiString)) return "0 ETH";
  const padded = weiString.padStart(19, "0");
  const whole = padded.slice(0, -18).replace(/^0+/, "") || "0";
  const frac = padded.slice(-18).replace(/0+$/, "");
  return frac ? `${whole}.${frac} ETH` : `${whole} ETH`;
}

export function formatRangeHalfPercent(widthTicks: number): string {
  const half = widthTicks / 2;
  const pctUp = (Math.pow(1.0001, half) - 1) * 100;
  const pctDown = (1 - Math.pow(1.0001, -half)) * 100;
  const avg = (pctUp + pctDown) / 2;
  return `±${avg.toFixed(1)}%`;
}

export function getAppLaunchUrl(): string | null {
  return safeExternalUrl(process.env.APP_URL);
}
