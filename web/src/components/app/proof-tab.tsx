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
  FORK_REPLAY,
  REACTIVE_COST_PER_SWAP,
  VERIFICATION,
  VERIFIED_ONCHAIN_LOOPS,
  chaserAdds,
  shortenHash,
  versusDeposit,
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
              Real market history · {FORK_REPLAY.swaps} real swaps
            </h3>
            <span className="text-xs font-mono" style={{ color: "var(--muted)" }}>
              Chaser&apos;s contracts, testnet settings, on a {FORK_REPLAY.network} fork · {FORK_REPLAY.pool}
            </span>
          </div>

          <div
            className="overflow-x-auto px-4 lg:px-6 py-3"
            style={{ borderBottom: "1px solid var(--border-soft)" }}
          >
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr style={{ borderBottom: "1px solid var(--border)", color: "var(--muted)" }}>
                  <th className="py-2 pr-4 font-medium">14 days</th>
                  <th className="py-2 pr-4 font-medium">HYPE price</th>
                  <th className="py-2 pr-4 font-medium text-right">Moves</th>
                  <th className="py-2 pr-4 font-medium text-right">Deposit</th>
                  <th className="py-2 pr-4 font-medium text-right">Left alone</th>
                  <th className="py-2 pr-4 font-medium text-right">With Chaser</th>
                  <th className="py-2 font-medium text-right">Chaser adds</th>
                </tr>
              </thead>
              <tbody>
                {FORK_REPLAY.periods.map((p) => (
                  <tr key={p.label} style={{ borderBottom: "1px solid var(--border-soft)" }}>
                    <td className="py-2 pr-4">
                      <div className="font-medium">{p.label}</div>
                      <div style={{ color: "var(--faint)" }}>{p.dates}</div>
                    </td>
                    <td className="py-2 pr-4 num">{p.hypeUsd}</td>
                    <td className="py-2 pr-4 num text-right">{p.moves}</td>
                    <td className="py-2 pr-4 num text-right">
                      ${Math.round(p.depositUsd).toLocaleString("en-US")}
                    </td>
                    <td className="py-2 pr-4 num text-right">
                      {versusDeposit(p.leftAloneUsd, p.depositUsd)}
                    </td>
                    <td className="py-2 pr-4 num text-right">
                      {versusDeposit(p.chaserUsd, p.depositUsd)}
                    </td>
                    <td className="py-2 num text-right font-medium">
                      {chaserAdds(p.chaserUsd, p.leftAloneUsd)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div
            className="px-4 lg:px-6 py-2.5 text-xs leading-relaxed space-y-1.5"
            style={{
              borderBottom: "1px solid var(--border-soft)",
              color: "var(--muted)",
            }}
          >
            <p>
              &quot;Left alone&quot; and &quot;With Chaser&quot; are the gain or loss against the same deposit: the same
              position, once never moved and once moved by Chaser. Every swap and every other provider&apos;s liquidity
              change of the period was replayed in order, and the pool matched the recorded price and liquidity at every
              swap.
            </p>
            <p>
              In both trending periods, Chaser kept the position adjacent to price while the static position sat out of
              range; in the wide-swinging period, moving at each reversal trailed the static range. Full method, all six
              runs (including 1,440-tick checks), and reproduction steps: backtest/replay/README.md.
            </p>
          </div>

          <div className="px-4 lg:px-6 py-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold">
                Verified on-chain Reactive loops ({network.name} &lt;-&gt; Lasna)
              </span>
              <span className="num font-mono" style={{ color: "var(--muted)" }}>
                Measured Reactive cost: {REACTIVE_COST_PER_SWAP} / swap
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
                    className="text-xs shrink-0"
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
            {VERIFICATION.passingForgeTests} passing Forge tests (including fork tests on Unichain Sepolia) and{" "}
            {VERIFICATION.killedMutants} killed mutants.
          </div>
        </aside>
      </div>
    </div>
  );
}
