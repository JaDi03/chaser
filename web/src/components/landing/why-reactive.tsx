import type { ReactNode } from "react";
import { Check, X } from "lucide-react";
import { ReactiveSymbol } from "@/components/landing/reactive-symbol";

const WITHOUT_REACTIVE = [
  "Requires an external server running 24/7 just to watch pool prices.",
  "If the server crashes or goes offline, your range sits idle out of position.",
  "Relies on an operator wallet holding private keys to submit move transactions.",
  "Keeps paying for monitoring infrastructure even when nobody is using the pool.",
];

const WITH_REACTIVE = [
  "No external server, keeper bot, or scheduled script runs anywhere off-chain.",
  "Reactive Network reads every swap on the pool in real time and tracks the trend timer on-chain.",
  "Once a real trend holds past the timer, Reactive alerts your personal vault across chains in seconds.",
  "Stops listening automatically when the last vault closes, spending nothing while a pool is empty.",
];

const PILLARS = [
  {
    title: "One shared watcher per pool",
    body: "Every user on the same pool shares one Reactive watcher instead of running a separate bot per vault. On mainnet pools, watching costs $0.07 to $0.36 a day for the entire pool.",
  },
  {
    title: "Verified before funds move",
    body: "Reactive sends the alert only after a trend confirms. Your vault still checks the live pool price itself before acting, so sudden spikes or stale signals are skipped.",
  },
  {
    title: "Your funds never leave your control",
    body: "Reactive never holds custody of your tokens and cannot withdraw them. Your wallet owns your vault directly, so you can pause automation or withdraw everything at any time.",
  },
];

export function WhyReactive({ flowDiagram }: { flowDiagram: ReactNode }) {
  return (
    <section
      id="why-reactive"
      className="scroll-mt-20 mx-auto max-w-6xl px-4 sm:px-6 py-16 sm:py-22 space-y-12"
      style={{ borderTop: "1px solid var(--border-soft)" }}
    >
      <div className="max-w-2xl space-y-3">
        <div className="chaser-kicker">Why Reactive</div>
        <h2 className="text-2xl sm:text-4xl font-medium tracking-[-0.022em] leading-tight">
          Why Chaser only works with Reactive Network.
        </h2>
        <p
          className="text-sm sm:text-base leading-relaxed"
          style={{ color: "var(--muted)" }}
        >
          A normal smart contract on Uniswap cannot watch the market on its own. Without Reactive, automated liquidity needs external servers running day and night. Chaser replaces that off-chain stack with autonomous contracts.
        </p>
      </div>

      {/* Live Interactive Schematic: How Reactive Watches and Moves a Vault */}
      {flowDiagram}

      {/* Side-by-Side Open Comparison: Off-Chain Bots vs. Reactive Network */}
      <div
        className="grid grid-cols-1 md:grid-cols-2 border-t pt-8 gap-10 md:gap-0"
        style={{ borderColor: "var(--border-soft)" }}
      >
        {/* Left: Traditional Off-Chain Approach */}
        <div className="md:pr-10 space-y-5">
          <div className="space-y-1">
            <div className="font-mono text-xs uppercase tracking-[0.08em]" style={{ color: "var(--faint)" }}>
              Traditional automated ranges
            </div>
            <h3 className="text-base sm:text-lg font-medium tracking-tight">
              Without Reactive: off-chain bots
            </h3>
          </div>

          <ul className="space-y-3.5 text-sm leading-relaxed" style={{ color: "var(--muted)" }}>
            {WITHOUT_REACTIVE.map((item) => (
              <li key={item} className="flex items-start gap-3">
                <span
                  className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md"
                  style={{
                    backgroundColor: "var(--elev)",
                    color: "var(--faint)",
                  }}
                  aria-hidden="true"
                >
                  <X className="h-3.5 w-3.5" />
                </span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Right: Reactive Network Approach */}
        <div
          className="pt-8 md:pt-0 md:pl-10 space-y-5 border-t md:border-t-0 md:border-l"
          style={{
            borderColor: "var(--border-soft)",
          }}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="font-mono text-xs uppercase tracking-[0.08em]" style={{ color: "var(--muted)" }}>
                How Chaser runs
              </div>
              <h3 className="text-base sm:text-lg font-medium tracking-tight">
                With Reactive Network: autonomous on-chain
              </h3>
            </div>
            <ReactiveSymbol size={28} className="shrink-0" />
          </div>

          <ul className="space-y-3.5 text-sm leading-relaxed" style={{ color: "var(--ink)" }}>
            {WITH_REACTIVE.map((item) => (
              <li key={item} className="flex items-start gap-3">
                <span
                  className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md"
                  style={{
                    backgroundColor: "var(--ok-soft)",
                    color: "var(--ok)",
                  }}
                  aria-hidden="true"
                >
                  <Check className="h-3.5 w-3.5" />
                </span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Three Plain-English Guarantees on Open Hairline Columns */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-8 md:gap-10">
        {PILLARS.map((pillar) => (
          <div
            key={pillar.title}
            className="pt-5 space-y-2 border-t"
            style={{ borderColor: "var(--border-soft)" }}
          >
            <h3 className="text-sm sm:text-base font-medium tracking-tight">
              {pillar.title}
            </h3>
            <p className="text-xs sm:text-sm leading-relaxed" style={{ color: "var(--muted)" }}>
              {pillar.body}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}
