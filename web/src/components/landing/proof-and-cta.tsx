import { ExternalLink, Shield } from "lucide-react";
import { CopyAddressButton } from "@/components/landing/copy-address-button";
import { ReactiveSymbol } from "@/components/landing/reactive-symbol";
import {
  LaunchAppButton,
  type DeployedLink,
} from "@/components/landing/launch-app-action";

interface ProofAndCtaProps {
  appUrl: string | null;
  contracts: DeployedLink[];
  testnetName: string;
}

export function ProofAndCta({
  appUrl,
  contracts,
  testnetName,
}: ProofAndCtaProps) {
  return (
    <section
      id="proof"
      className="scroll-mt-20 mx-auto max-w-6xl px-4 sm:px-6 py-16 sm:py-22 space-y-14 sm:space-y-16"
      style={{ borderTop: "1px solid var(--border-soft)" }}
    >
      {/* Unified Hairline KPI Strip */}
      <div className="space-y-6">
        <div className="max-w-2xl space-y-3">
          <div className="chaser-kicker">Verification</div>
          <h2 className="text-2xl sm:text-4xl font-medium tracking-[-0.022em] leading-tight">
            Run on real market history. Verified on&#8209;chain.
          </h2>
          <p className="text-sm sm:text-base leading-relaxed" style={{ color: "var(--muted)" }}>
            The deployed contracts were run through real Unichain mainnet swaps on a fork, and every move on {testnetName} and Reactive Lasna links to its transactions.
          </p>
        </div>

        <div
          className="chaser-ticks grid grid-cols-2 lg:grid-cols-4 border-y px-3 sm:px-5"
          style={{ borderColor: "var(--border-soft)" }}
        >
          <div className="py-5 pr-4 sm:py-6 sm:pr-6 space-y-1.5 min-w-0 border-r border-b lg:border-b-0" style={{ borderColor: "var(--border-soft)" }}>
            <div className="num text-xl sm:text-2xl lg:text-[32px] font-medium tracking-tight">
              507,443
            </div>
            <div className="text-sm leading-relaxed" style={{ color: "var(--muted)" }}>
              Real USDC/HYPE swaps replayed on a mainnet fork; price and liquidity matched the record at every swap
            </div>
          </div>

          <div className="py-5 pl-4 sm:py-6 sm:pl-6 lg:pr-6 space-y-1.5 min-w-0 border-b lg:border-b-0 lg:border-r" style={{ borderColor: "var(--border-soft)" }}>
            <div className="num text-xl sm:text-2xl lg:text-[32px] font-medium tracking-tight">
              $0.0000214
            </div>
            <div className="text-sm leading-relaxed" style={{ color: "var(--muted)" }}>
              Reactive watching cost per swap (79,592 gas), shared across every vault
            </div>
          </div>

          <div className="py-5 pr-4 sm:py-6 sm:pr-6 lg:pl-6 space-y-1.5 min-w-0 border-r" style={{ borderColor: "var(--border-soft)" }}>
            <div className="num text-xl sm:text-2xl lg:text-[32px] font-medium tracking-tight">
              13
            </div>
            <div className="text-sm leading-relaxed" style={{ color: "var(--muted)" }}>
              Verified on-chain vault moves across 5 Lasna reactions (2 to 4 s latency)
            </div>
          </div>

          <div className="py-5 pl-4 sm:py-6 sm:pl-6 space-y-1.5 min-w-0">
            <div className="num text-xl sm:text-2xl lg:text-[32px] font-medium tracking-tight">
              126
            </div>
            <div className="text-sm leading-relaxed" style={{ color: "var(--muted)" }}>
              Passing Forge tests (including fork tests on Unichain Sepolia) and 930 killed mutants
            </div>
          </div>
        </div>
      </div>

      {/* Operational Economics + Copyable Live Contracts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
        {/* Left 6 Cols: Open 2x2 Operational Guarantees */}
        <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-8 text-sm">
          <div className="pt-5 space-y-2.5 border-t" style={{ borderColor: "var(--border-soft)" }}>
            <div className="font-mono text-xs uppercase tracking-[0.08em]" style={{ color: "var(--faint)" }}>
              Batched alerts
            </div>
            <div className="space-y-1.5">
              <div className="num text-xl font-medium tracking-tight">186,614 gas</div>
              <p className="leading-relaxed" style={{ color: "var(--muted)" }}>
                Measured for 5 vault moves triggered in a single reaction (up to 8 per reaction).
              </p>
            </div>
          </div>

          <div className="pt-5 space-y-2.5 border-t" style={{ borderColor: "var(--border-soft)" }}>
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs uppercase tracking-[0.08em]" style={{ color: "var(--faint)" }}>
                Automatic idle stop
              </span>
              <span
                className="rounded-sm px-2 py-0.5 font-mono text-xs font-medium"
                style={{
                  backgroundColor: "var(--ok-soft)",
                  color: "var(--ok)",
                }}
              >
                Zero waste
              </span>
            </div>
            <div className="space-y-1.5">
              <div className="num text-xl font-medium tracking-tight">0 REACT idle</div>
              <p className="leading-relaxed" style={{ color: "var(--muted)" }}>
                Stops watching pool swaps automatically whenever the last active vault closes.
              </p>
            </div>
          </div>

          <div className="pt-5 space-y-2.5 border-t" style={{ borderColor: "var(--border-soft)" }}>
            <div className="font-mono text-xs uppercase tracking-[0.08em]" style={{ color: "var(--faint)" }}>
              Per-vault reserve
            </div>
            <div className="space-y-1.5">
              <div className="num text-xl font-medium tracking-tight">Self-funded gas</div>
              <p className="leading-relaxed" style={{ color: "var(--muted)" }}>
                Each vault pays for its own moves from a small reserve. Positions that do not move spend nothing.
              </p>
            </div>
          </div>

          <div className="pt-5 space-y-2.5 border-t" style={{ borderColor: "var(--border-soft)" }}>
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs uppercase tracking-[0.08em]" style={{ color: "var(--faint)" }}>
                Direct custody
              </span>
              <Shield className="h-3.5 w-3.5" style={{ color: "var(--ok)" }} />
            </div>
            <div className="space-y-1.5">
              <div className="num text-xl font-medium tracking-tight">Owner-only exit</div>
              <p className="leading-relaxed" style={{ color: "var(--muted)" }}>
                Withdraw and Pause remain callable directly on-chain even if Reactive stops.
              </p>
            </div>
          </div>
        </div>

        {/* Right 6 Cols: Open Institutional Contract Table with 1-click Copy */}
        <div
          className="lg:col-span-6 pt-5 border-t space-y-4"
          style={{ borderColor: "var(--border-soft)" }}
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-base font-semibold tracking-tight">Deployed testnet contracts</h3>
            <span className="font-mono text-xs" style={{ color: "var(--muted)" }}>
              Verified on-chain
            </span>
          </div>

          <div
            className="divide-y divide-[var(--border-soft)] border-y text-sm"
            style={{ borderColor: "var(--border-soft)" }}
          >
            {contracts.map((item) => (
              <div
                key={item.label}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3 py-3"
              >
                <div className="min-w-0">
                  <div className="font-medium">{item.label}</div>
                  <div style={{ color: "var(--muted)" }}>{item.network}</div>
                </div>
                <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                  {item.url ? (
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="chaser-link font-mono inline-flex items-center gap-1"
                    >
                      <span>{item.shortAddress}</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  ) : (
                    <span className="font-mono" style={{ color: "var(--muted)" }}>
                      {item.shortAddress}
                    </span>
                  )}
                  <CopyAddressButton address={item.address} label={item.label} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Open Architectural Closing CTA on Uniform Canvas */}
      <div
        className="pt-12 sm:pt-14 border-t flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6 text-left"
        style={{ borderColor: "var(--border-soft)" }}
      >
        <div className="max-w-xl space-y-3">
          <div className="inline-flex items-center gap-2 font-mono text-xs" style={{ color: "var(--muted)" }}>
            <ReactiveSymbol size={18} />
            <span>Uniswap v4 and Reactive Network</span>
          </div>

          <h2 className="text-2xl sm:text-3xl font-medium tracking-[-0.022em]">
            Try Chaser on {testnetName}.
          </h2>

          <p
            className="text-sm sm:text-base leading-relaxed"
            style={{ color: "var(--muted)" }}
          >
            Inspect deployed vaults and on-chain Reactive loops without connecting a wallet, or mint free test tokens and watch a vault reposition automatically in 60 seconds.
          </p>
        </div>

        <div className="shrink-0 flex flex-wrap items-center gap-3">
          <LaunchAppButton
            appUrl={appUrl}
            contracts={contracts}
            className="h-11 rounded-md px-6 text-sm"
          >
            Launch App
          </LaunchAppButton>
        </div>
      </div>
    </section>
  );
}
