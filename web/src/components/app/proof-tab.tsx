"use client";

import { ArrowLeft, ExternalLink } from "lucide-react";
import { CopyAddressButton } from "@/components/landing/copy-address-button";
import {
  explorerAddressUrl,
  explorerTxUrl,
  shortenAddress,
  type NetworkConfig,
} from "@/lib/networks";
import {
  BACKTEST_SUMMARY,
  VERIFIED_ONCHAIN_LOOPS,
  shortenHash,
} from "@/lib/proof";

interface ProofTabProps {
  network: NetworkConfig;
  onBackToPool: () => void;
}

export function ProofTab({ network, onBackToPool }: ProofTabProps) {
  const reactiveExplorer = network.reactive.explorer;
  const reactiveContractUrl = explorerAddressUrl(
    reactiveExplorer,
    network.chaser.reactive
  );
  const factoryContractUrl = explorerAddressUrl(
    network.explorer,
    network.chaser.factory
  );

  const contracts = [
    ...(network.chaser.factory
      ? [
          {
            label: "ChaserFactory",
            networkLabel: `${network.name} (${network.chainId})`,
            address: network.chaser.factory,
            url: factoryContractUrl,
          },
        ]
      : []),
    ...(network.chaser.reactive
      ? [
          {
            label: "ChaserReactive",
            networkLabel: `${network.testnet ? "Reactive Lasna" : "Reactive Mainnet"} (${network.reactive.chainId})`,
            address: network.chaser.reactive,
            url: reactiveContractUrl,
          },
        ]
      : []),
    {
      label: "Uniswap v4 PoolManager",
      networkLabel: "Official v4 core",
      address: network.uniswap.poolManager,
      url: explorerAddressUrl(network.explorer, network.uniswap.poolManager),
    },
    {
      label: "Uniswap v4 PositionManager",
      networkLabel: "Official v4 periphery",
      address: network.uniswap.positionManager,
      url: explorerAddressUrl(
        network.explorer,
        network.uniswap.positionManager
      ),
    },
    {
      label: "Reactive CallbackProxy",
      networkLabel: network.name,
      address: network.reactive.callbackProxy,
      url: explorerAddressUrl(network.explorer, network.reactive.callbackProxy),
    },
  ];

  return (
    <div className="flex-1 flex flex-col min-w-0">
      {/* Flat Full-Width Proof Header */}
      <div
        className="flex flex-wrap items-center justify-between gap-3 px-4 lg:px-6 py-4"
        style={{ borderBottom: "1px solid var(--border-soft)" }}
      >
        <div>
          <h2 className="text-lg font-semibold tracking-tight">
            Proof &amp; deployed contracts
          </h2>
          <p className="mt-0.5 text-xs" style={{ color: "var(--muted)" }}>
            No wallet needed. Every figure is reproducible from the repository and verifiable on Uniscan and Reactscan.
          </p>
        </div>
        <button
          type="button"
          onClick={onBackToPool}
          className="chaser-btn inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to live pool</span>
        </button>
      </div>

      {/* Full-Bleed 2-Pane Split (Backtest + Loops left, Deployed Contracts sidebar right) */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_396px] min-w-0">
        {/* Left: Backtest KPI Strip + Verified Loops Table */}
        <div className="flex flex-col min-w-0">
          <div
            className="flex flex-wrap items-baseline justify-between gap-2 px-4 lg:px-6 py-3"
            style={{ borderBottom: "1px solid var(--border-soft)" }}
          >
            <h3 className="text-sm font-semibold">
              Mainnet backtest · {BACKTEST_SUMMARY.totalSwaps} real swaps
            </h3>
            <span className="text-xs font-mono" style={{ color: "var(--muted)" }}>
              Unichain &amp; Base · {BACKTEST_SUMMARY.positionSizeUsd} position
            </span>
          </div>

          <div
            className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x text-xs"
            style={{
              borderBottom: "1px solid var(--border-soft)",
              borderColor: "var(--border-soft)",
            }}
          >
            <div className="px-4 lg:px-6 py-4">
              <div
                className="num text-2xl font-semibold"
                style={{ color: "var(--ok)" }}
              >
                {BACKTEST_SUMMARY.totalNetUsd}
              </div>
              <div
                className="mt-1 leading-relaxed"
                style={{ color: "var(--muted)" }}
              >
                Net across {BACKTEST_SUMMARY.unichainRuns} Unichain runs after Reactive costs ({BACKTEST_SUMMARY.erc20OnlyNetUsd} ERC-20 pools only)
              </div>
            </div>

            <div
              className="px-4 lg:px-6 py-4"
              style={{ borderColor: "var(--border-soft)" }}
            >
              <div className="num text-2xl font-semibold">
                {BACKTEST_SUMMARY.worstVsHoldUsd}
              </div>
              <div
                className="mt-1 leading-relaxed"
                style={{ color: "var(--muted)" }}
              >
                Worst run vs. leaving the position alone (never worse across {BACKTEST_SUMMARY.totalRuns} runs)
              </div>
            </div>

            <div
              className="px-4 lg:px-6 py-4"
              style={{ borderColor: "var(--border-soft)" }}
            >
              <div
                className="num text-2xl font-semibold"
                style={{ color: "var(--neg)" }}
              >
                {BACKTEST_SUMMARY.naiveChaseNetUsd}
              </div>
              <div
                className="mt-1 leading-relaxed"
                style={{ color: "var(--muted)" }}
              >
                Naive chasing with no distance rule on the exact same swaps
              </div>
            </div>
          </div>

          <div
            className="px-4 lg:px-6 py-2.5 text-xs leading-relaxed"
            style={{
              borderBottom: "1px solid var(--border-soft)",
              color: "var(--faint)",
            }}
          >
            Scope note: two of the three backtested Unichain price series use native ETH, while Chaser vaults currently support ERC-20 pairs only ({BACKTEST_SUMMARY.erc20OnlyNetUsd} net on ERC-20 USDC/HYPE alone).
          </div>

          <div className="px-4 lg:px-6 py-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold">
                Verified on-chain Reactive loops ({network.name} &lt;-&gt; Lasna)
              </span>
              <span className="num font-mono" style={{ color: "var(--muted)" }}>
                Measured Reactive cost: {BACKTEST_SUMMARY.measuredCostPerSwap} / swap
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr
                    style={{
                      borderBottom: "1px solid var(--border)",
                      color: "var(--muted)",
                    }}
                  >
                    <th className="py-2.5 pr-4 font-medium">Loop</th>
                    <th className="py-2.5 pr-4 font-medium">Origin Swap</th>
                    <th className="py-2.5 pr-4 font-medium">Reactive (Lasna)</th>
                    <th className="py-2.5 pr-4 font-medium">Vault Moved</th>
                    <th className="py-2.5 font-medium text-right">Latency</th>
                  </tr>
                </thead>
                <tbody className="font-mono num">
                  {VERIFIED_ONCHAIN_LOOPS.map((row, idx) => {
                    const swapUrl = explorerTxUrl(
                      network.explorer,
                      row.originSwapHash
                    );
                    const lasnaUrl = row.reactiveLasnaHash
                      ? explorerTxUrl(reactiveExplorer, row.reactiveLasnaHash)
                      : reactiveContractUrl;
                    const movedUrl = row.vaultMovedHash
                      ? explorerTxUrl(network.explorer, row.vaultMovedHash)
                      : factoryContractUrl;
                    const isLast = idx === VERIFIED_ONCHAIN_LOOPS.length - 1;

                    return (
                      <tr
                        key={row.id}
                        style={
                          isLast
                            ? undefined
                            : { borderBottom: "1px solid var(--border-soft)" }
                        }
                      >
                        <td
                          className="py-2.5 pr-4 font-sans whitespace-nowrap"
                          style={{ color: "var(--muted)" }}
                        >
                          {row.label}
                        </td>
                        <td className="py-2.5 pr-4 whitespace-nowrap">
                          {swapUrl ? (
                            <a
                              href={swapUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="chaser-link inline-flex items-center gap-1"
                            >
                              <span>{shortenHash(row.originSwapHash)}</span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          ) : (
                            <span>{shortenHash(row.originSwapHash)}</span>
                          )}
                        </td>
                        <td className="py-2.5 pr-4 whitespace-nowrap">
                          {lasnaUrl ? (
                            <a
                              href={lasnaUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="chaser-link inline-flex items-center gap-1"
                            >
                              <span>
                                {row.reactiveLasnaHash
                                  ? shortenHash(row.reactiveLasnaHash)
                                  : `Block ${row.reactiveBlock}`}
                              </span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          ) : (
                            <span>Block {row.reactiveBlock}</span>
                          )}
                        </td>
                        <td className="py-2.5 pr-4 whitespace-nowrap">
                          {movedUrl ? (
                            <a
                              href={movedUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="chaser-link inline-flex items-center gap-1"
                            >
                              <span>{row.vaultMovedLabel}</span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          ) : (
                            <span>{row.vaultMovedLabel}</span>
                          )}
                        </td>
                        <td
                          className="py-2.5 text-right whitespace-nowrap"
                          style={{ color: "var(--muted)" }}
                        >
                          {row.latencyLabel}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Right Flush Sidebar: Deployed Contracts */}
        <aside
          className="flex flex-col border-t lg:border-t-0 lg:border-l"
          style={{
            backgroundColor: "var(--surface)",
            borderColor: "var(--border-soft)",
          }}
        >
          <div
            className="px-4 lg:px-5 py-4"
            style={{ borderBottom: "1px solid var(--border-soft)" }}
          >
            <h3 className="text-sm font-semibold">Deployed contracts</h3>
            <p className="mt-0.5 text-xs" style={{ color: "var(--muted)" }}>
              Read from{" "}
              <span className="font-mono">config/networks/unichain-sepolia.json</span>.
            </p>
          </div>

          <div
            className="divide-y text-xs"
            style={{ borderColor: "var(--border-soft)" }}
          >
            {contracts.map((item) => (
              <div
                key={item.label}
                className="flex flex-col gap-1.5 px-4 lg:px-5 py-3.5"
                style={{ borderColor: "var(--border-soft)" }}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-medium">{item.label}</span>
                  <span
                    className="text-[11px] shrink-0"
                    style={{ color: "var(--muted)" }}
                  >
                    {item.networkLabel}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  {item.url ? (
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="chaser-link inline-flex items-center gap-1 font-mono"
                    >
                      <span>{shortenAddress(item.address)}</span>
                      <ExternalLink className="h-3 w-3 shrink-0" />
                    </a>
                  ) : (
                    <span className="font-mono" style={{ color: "var(--muted)" }}>
                      {shortenAddress(item.address)}
                    </span>
                  )}
                  <CopyAddressButton address={item.address} label={item.label} />
                </div>
              </div>
            ))}
          </div>

          <div
            className="mt-auto px-4 lg:px-5 py-4 text-xs leading-relaxed"
            style={{
              borderTop: "1px solid var(--border-soft)",
              color: "var(--faint)",
            }}
          >
            Built with Uniswap v4 and{" "}
            <span style={{ color: "var(--muted)" }}>reactive-lib-omni</span>.{" "}
            {BACKTEST_SUMMARY.passingForgeTests} passing Forge tests (including mainnet fork) and{" "}
            {BACKTEST_SUMMARY.killedMutants} killed mutants.
          </div>
        </aside>
      </div>
    </div>
  );
}
