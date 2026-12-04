import {
  createPublicClient,
  defineChain,
  http,
  type Chain,
  type PublicClient,
} from "viem";
import { unichain, unichainSepolia } from "viem/chains";
import { createConfig, type Config } from "wagmi";
import { injected } from "wagmi/connectors";
import { getActiveNetworks, type NetworkConfig } from "@/lib/networks";

const KNOWN_VIEM_CHAINS: Record<number, Chain> = {
  [unichainSepolia.id]: unichainSepolia,
  [unichain.id]: unichain,
};

export function toViemChain(net: NetworkConfig): Chain {
  const base = KNOWN_VIEM_CHAINS[net.chainId];
  return defineChain({
    ...(base ?? {}),
    id: net.chainId,
    name: net.name,
    testnet: net.testnet,
    nativeCurrency: base?.nativeCurrency ?? {
      name: "Ether",
      symbol: "ETH",
      decimals: 18,
    },
    rpcUrls: {
      default: { http: [net.rpcUrl] },
    },
    blockExplorers: {
      default: {
        name: "Explorer",
        url: net.explorer,
      },
    },
  });
}

export function toReactiveChain(net: NetworkConfig): Chain {
  return defineChain({
    id: net.reactive.chainId,
    name: net.testnet ? "Reactive Lasna" : "Reactive Mainnet",
    testnet: net.testnet,
    nativeCurrency: {
      name: "REACT",
      symbol: "REACT",
      decimals: 18,
    },
    rpcUrls: {
      default: { http: [net.reactive.rpcUrl] },
    },
    ...(net.reactive.explorer
      ? {
          blockExplorers: {
            default: {
              name: "Reactscan",
              url: net.reactive.explorer,
            },
          },
        }
      : {}),
  });
}

export function createChaserWagmiConfig(): Config {
  const active = getActiveNetworks();
  const chains = active.map(toViemChain);
  if (chains.length === 0) {
    throw new Error("No active Chaser networks found in synced network config.");
  }

  const transports = Object.fromEntries(
    active.map((net) => [
      net.chainId,
      http(net.rpcUrl, {
        batch: { batchSize: 32, wait: 25 },
        retryCount: 1,
        timeout: 12_000,
      }),
    ])
  );

  return createConfig({
    chains: chains as [Chain, ...Chain[]],
    connectors: [injected()],
    transports,
    ssr: true,
  });
}

export function createDestinationPublicClient(net: NetworkConfig): PublicClient {
  return createPublicClient({
    chain: toViemChain(net),
    transport: http(net.rpcUrl, {
      batch: { batchSize: 32, wait: 25 },
      retryCount: 1,
      timeout: 12_000,
    }),
  });
}

export function createReactivePublicClient(net: NetworkConfig): PublicClient {
  return createPublicClient({
    chain: toReactiveChain(net),
    transport: http(net.reactive.rpcUrl, {
      batch: { batchSize: 16, wait: 25 },
      retryCount: 1,
      timeout: 12_000,
    }),
  });
}
