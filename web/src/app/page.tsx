import {
  explorerAddressUrl,
  formatEthFromWei,
  formatRangeHalfPercent,
  getActiveTestnet,
  getAppLaunchUrl,
  shortenAddress,
} from "@/lib/networks";
import { LandingHeader } from "@/components/landing/landing-header";
import { LandingHero } from "@/components/landing/landing-hero";
import { ReactiveFlowSchematic } from "@/components/landing/reactive-flow-schematic";
import { CreationArtwork } from "@/components/landing/creation-artwork";
import { WhyReactive } from "@/components/landing/why-reactive";
import { OperationDiagrams } from "@/components/landing/operation-diagrams";
import { StrategyComparison } from "@/components/landing/strategy-comparison";
import { ProofAndCta } from "@/components/landing/proof-and-cta";
import type { DeployedLink } from "@/components/landing/launch-app-action";

export default function Home() {
  const testnet = getActiveTestnet();
  const appUrl = getAppLaunchUrl();

  const params = testnet?.chaser.params;
  const widthTicks = params?.widthTicks ?? 960;
  const confirmSeconds = params?.confirmSeconds ?? 60;
  const maxDeviationTicks = params?.maxDeviationTicks ?? 240;
  const maxVaults = params?.maxVaults ?? 30;
  const reserveEth = params?.callbackReserveWei
    ? formatEthFromWei(params.callbackReserveWei)
    : "0.002 ETH";
  const rangeHalfPct = formatRangeHalfPercent(widthTicks);

  const contracts: DeployedLink[] = [];
  if (testnet) {
    if (testnet.chaser.factory) {
      contracts.push({
        label: "ChaserFactory",
        network: `${testnet.name} (${testnet.chainId})`,
        address: testnet.chaser.factory,
        shortAddress: shortenAddress(testnet.chaser.factory),
        url: explorerAddressUrl(testnet.explorer, testnet.chaser.factory),
      });
    }
    if (testnet.chaser.reactive) {
      contracts.push({
        label: "ChaserReactive",
        network: `Reactive Lasna (${testnet.reactive.chainId})`,
        address: testnet.chaser.reactive,
        shortAddress: shortenAddress(testnet.chaser.reactive),
        url: explorerAddressUrl(
          testnet.reactive.explorer,
          testnet.chaser.reactive
        ),
      });
    }
    contracts.push(
      {
        label: "Uniswap v4 PoolManager",
        network: "Official v4 core",
        address: testnet.uniswap.poolManager,
        shortAddress: shortenAddress(testnet.uniswap.poolManager),
        url: explorerAddressUrl(testnet.explorer, testnet.uniswap.poolManager),
      },
      {
        label: "Uniswap v4 PositionManager",
        network: "Official v4 periphery",
        address: testnet.uniswap.positionManager,
        shortAddress: shortenAddress(testnet.uniswap.positionManager),
        url: explorerAddressUrl(
          testnet.explorer,
          testnet.uniswap.positionManager
        ),
      },
      {
        label: "Reactive CallbackProxy",
        network: testnet.name,
        address: testnet.reactive.callbackProxy,
        shortAddress: shortenAddress(testnet.reactive.callbackProxy),
        url: explorerAddressUrl(
          testnet.explorer,
          testnet.reactive.callbackProxy
        ),
      }
    );
  }

  return (
    <div id="top" className="flex min-h-screen flex-col">
      <LandingHeader appUrl={appUrl} contracts={contracts} />

      <main className="flex-1">
        <LandingHero
          appUrl={appUrl}
          contracts={contracts}
          artwork={<CreationArtwork />}
        />

        <WhyReactive
          flowDiagram={
            <ReactiveFlowSchematic
              rangeHalfPct={rangeHalfPct}
              widthTicks={widthTicks}
              confirmSeconds={confirmSeconds}
              maxDeviationTicks={maxDeviationTicks}
              reserveEth={reserveEth}
              maxVaults={maxVaults}
            />
          }
        />

        <OperationDiagrams
          rangeHalfPct={rangeHalfPct}
          confirmSeconds={confirmSeconds}
        />

        <StrategyComparison />

        <ProofAndCta
          appUrl={appUrl}
          contracts={contracts}
          testnetName={testnet?.name ?? "Unichain Sepolia"}
        />
      </main>

      <footer
        className="mx-auto w-full max-w-6xl px-4 sm:px-6 py-7 flex flex-wrap items-center justify-between gap-3 text-xs"
        style={{
          borderTop: "1px solid var(--border-soft)",
          color: "var(--faint)",
        }}
      >
        <span>Chaser: automated Uniswap v4 liquidity on Reactive Network</span>
        <span>Non-custodial personal vaults, zero swaps on move, withdraw anytime</span>
      </footer>
    </div>
  );
}
