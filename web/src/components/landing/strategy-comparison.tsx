"use client";

import { useState } from "react";
import { cn } from "@/lib/cn";

type RegimeId = "all" | "trend" | "sideways" | "erc20" | "base";

interface RegimeData {
  id: RegimeId;
  label: string;
  context: string;
  staticVal: string;
  staticSub: string;
  staticDesc: string;
  chaseVal: string;
  chaseBarPct: number;
  chasePositive?: boolean;
  chaseSub: string;
  chaseDesc: string;
  chaseMoves: string;
  chaserVal: string;
  chaserBarPct: number;
  chaserNeutral?: boolean;
  chaserSub: string;
  chaserDesc: string;
  chaserMoves: string;
}

const REGIMES: RegimeData[] = [
  {
    id: "all",
    label: "All 9 Unichain runs",
    context: "1,257,726 real swaps, 3 pools over 42 days, $10,000 position",
    staticVal: "$0",
    staticSub: "Reference baseline (untouched 10% range)",
    staticDesc:
      "Works in flat markets, then sits completely idle once a real trend leaves your range until you intervene manually.",
    chaseVal: "−$785",
    chaseBarPct: 54,
    chaseSub: "Net vs. static across 9 Unichain runs (3,386 moves)",
    chaseDesc:
      "Recenters immediately on every exit and suffers severe whipsaw losses in flat windows (up to −\u2060$1,359 in 14 days).",
    chaseMoves: "3,386 moves",
    chaserVal: "+$1,463",
    chaserBarPct: 100,
    chaserSub: "Net after $27 watch cost (+$800 on ERC-20 USDC/HYPE alone)",
    chaserDesc:
      "Earns +$123 to +$431 extra per 14-day trending window while staying untouched in sideways markets (max −\u2060$5 watch cost).",
    chaserMoves: "13 moves, 0 swaps",
  },
  {
    id: "trend",
    label: "Trending (6)",
    context: "769,572 swaps across 6 trending 14-day windows (falling and rising)",
    staticVal: "$0",
    staticSub: "Idle after breakout",
    staticDesc:
      "Stops earning swap fees as soon as price moves past the edge and waits out the rest of the trend.",
    chaseVal: "+$2,886",
    chaseBarPct: 92,
    chasePositive: true,
    chaseSub: "Gross vs. static at the cost of 2,194 moves",
    chaseDesc:
      "Captures one-way trends, though ETH/USDT0 falling still lost −$149 due to 284 rapid re-mints.",
    chaseMoves: "2,194 moves",
    chaserVal: "+$1,473",
    chaserBarPct: 86,
    chaserSub: "Net after $16 watch cost (+$123 to +$431 per 14-day window)",
    chaserDesc:
      "Follows sustained trends in 2 to 3 single-sided moves per window with zero swaps and predictable gas.",
    chaserMoves: "13 moves, 0 swaps",
  },
  {
    id: "sideways",
    label: "Sideways (3)",
    context: "488,154 swaps across 3 sideways 14-day Unichain windows",
    staticVal: "$0",
    staticSub: "Best regime for a static range",
    staticDesc:
      "Price oscillates inside or near the band with zero unnecessary repositioning.",
    chaseVal: "−$3,672",
    chaseBarPct: 100,
    chaseSub: "Combined whipsaw loss across 3 flat windows (max −\u2060$1,359)",
    chaseDesc:
      "Chased every bounce across the edge: −\u2060$1,133 (ETH/USDC), −\u2060$1,359 (USDC/HYPE), and −\u2060$1,180 (ETH/USDT0).",
    chaseMoves: "1,192 moves",
    chaserVal: "−$10",
    chaserBarPct: 4,
    chaserNeutral: true,
    chaserSub: "$0 gross, Reactive watch cost only (max −\u2060$5/window)",
    chaserDesc:
      "Trigger line stayed untouched across all 488,154 swaps. Zero moves and zero whipsaw loss.",
    chaserMoves: "0 moves, 0 swaps",
  },
  {
    id: "erc20",
    label: "ERC-20 only",
    context: "507,443 swaps on USDC/HYPE 0.05% over 42 days (ERC-20 pair)",
    staticVal: "$0",
    staticSub: "Reference baseline on ERC-20 pair",
    staticDesc:
      "Shown separately from native ETH pools because the current Chaser vault operates directly on ERC-20 token pairs.",
    chaseVal: "+$649",
    chaseBarPct: 76,
    chasePositive: true,
    chaseSub: "Volatile: +$1,560 bull, +$449 bear, −$1,359 sideways",
    chaseDesc:
      "Executed 1,737 moves over 42 days and gave back $1,359 during the 14-day sideways period.",
    chaseMoves: "1,737 moves",
    chaserVal: "+$800",
    chaserBarPct: 100,
    chaserSub: "Net over 42 days (+$431 bear, +$372 bull, −$3 sideways)",
    chaserDesc:
      "Beat both static and naive chasing on the ERC-20 pair with only 5 total moves and 0 swaps.",
    chaserMoves: "5 moves, 0 swaps",
  },
  {
    id: "base",
    label: "Base holdout",
    context: "110,831 swaps on Base mainnet out-of-sample (2 pools, 7 days)",
    staticVal: "$0",
    staticSub: "Out-of-sample check (ETH/USDC and USDC/cbBTC)",
    staticDesc:
      "Held steady on Base pools that were never used to choose Chaser parameters.",
    chaseVal: "−$1,101",
    chaseBarPct: 96,
    chaseSub: "−$653 on ETH/USDC and −$448 on USDC/cbBTC",
    chaseDesc:
      "Immediate recentering lost over 11% on $10,000 in 7 days across 316 moves.",
    chaseMoves: "316 moves",
    chaserVal: "−$2.37",
    chaserBarPct: 3,
    chaserNeutral: true,
    chaserSub: "$0 gross, only $2.37 Reactive watch cost",
    chaserDesc:
      "Zero false triggers out of sample, showing the one-width rule resists noise on another chain.",
    chaserMoves: "0 moves, 0 swaps",
  },
];

export function StrategyComparison() {
  const [regimeId, setRegimeId] = useState<RegimeId>("all");
  const current = REGIMES.find((r) => r.id === regimeId) ?? REGIMES[0];

  return (
    <section
      id="comparison"
      className="scroll-mt-20 mx-auto max-w-6xl px-4 sm:px-6 py-16 sm:py-22 space-y-8"
      style={{ borderTop: "1px solid var(--border-soft)" }}
    >
      <div className="max-w-2xl space-y-3">
        <div className="chaser-kicker">Benchmark</div>
        <h2 className="text-2xl sm:text-4xl font-medium tracking-[-0.022em] leading-tight">
          Waiting too long leaves fees behind. Moving too fast burns capital.
        </h2>
        <p
          className="text-sm sm:text-base leading-relaxed"
          style={{ color: "var(--muted)" }}
        >
          Simulated on 1,368,557 real Uniswap v4 mainnet swaps ($10,000 position, 42 days per Unichain pool). Each figure shows net extra return vs. an untouched static range.
        </p>
      </div>

      {/* Crisp Regime Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex flex-wrap items-center gap-1 rounded-md p-1 font-mono text-xs tracking-[-0.02em]"
          style={{
            backgroundColor: "var(--surface)",
            border: "1px solid var(--border)",
          }}
          role="tablist"
          aria-label="Backtest market regime"
        >
          {REGIMES.map((regime) => {
            const active = regime.id === current.id;
            return (
              <button
                key={regime.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setRegimeId(regime.id)}
                className={cn(
                  "rounded-sm px-3 py-1.5 font-medium transition-colors cursor-pointer"
                )}
                style={{
                  backgroundColor: active ? "var(--elev)" : "transparent",
                  color: active ? "var(--ink)" : "var(--muted)",
                  border: active
                    ? "1px solid var(--border-strong)"
                    : "1px solid transparent",
                }}
              >
                {regime.label}
              </button>
            );
          })}
        </div>

        <span className="num text-xs" style={{ color: "var(--muted)" }}>
          {current.context}
        </span>
      </div>

      {/* Open 3-Column Comparison with Semantic Top Rules */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-8 md:gap-10">
        {/* Static */}
        <div
          className="pt-6 border-t-2 flex flex-col justify-between space-y-5"
          style={{ borderColor: "var(--border-strong)" }}
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium" style={{ color: "var(--muted)" }}>
                Static position
              </span>
              <span
                className="num font-mono rounded-sm px-2 py-0.5"
                style={{
                  backgroundColor: "var(--elev)",
                  color: "var(--faint)",
                }}
              >
                0 moves
              </span>
            </div>

            <div className="space-y-1">
              <div className="num text-3xl sm:text-4xl font-medium tracking-tight">
                {current.staticVal}
              </div>
              <div className="text-xs" style={{ color: "var(--muted)" }}>
                {current.staticSub}
              </div>
            </div>

            <div
              className="h-1.5 w-full rounded-full overflow-hidden"
              style={{ backgroundColor: "var(--elev)" }}
            >
              <div
                className="h-full w-[8%] rounded-full"
                style={{ backgroundColor: "var(--faint)", opacity: 0.55 }}
              />
            </div>

            <p className="text-sm leading-relaxed" style={{ color: "var(--muted)" }}>
              {current.staticDesc}
            </p>
          </div>
        </div>

        {/* Naive Chase Bot */}
        <div
          className="pt-6 border-t-2 flex flex-col justify-between space-y-5"
          style={{
            borderColor: current.chasePositive ? "var(--warn)" : "var(--neg)",
          }}
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium" style={{ color: "var(--neg)" }}>
                Naive chase bots
              </span>
              <span
                className="num font-mono rounded-sm px-2 py-0.5"
                style={{
                  backgroundColor: "var(--neg-soft)",
                  color: "var(--neg)",
                }}
              >
                {current.chaseMoves}
              </span>
            </div>

            <div className="space-y-1">
              <div
                className="num text-3xl sm:text-4xl font-medium tracking-tight"
                style={{
                  color: current.chasePositive ? "var(--warn)" : "var(--neg)",
                }}
              >
                {current.chaseVal}
              </div>
              <div className="text-xs" style={{ color: "var(--muted)" }}>
                {current.chaseSub}
              </div>
            </div>

            <div
              className="h-1.5 w-full rounded-full overflow-hidden"
              style={{ backgroundColor: "var(--elev)" }}
            >
              <div
                className="h-full rounded-full transition-[width] duration-400 ease-out"
                style={{
                  width: `${current.chaseBarPct}%`,
                  backgroundColor: current.chasePositive
                    ? "var(--warn)"
                    : "var(--neg)",
                }}
              />
            </div>

            <p className="text-sm leading-relaxed" style={{ color: "var(--muted)" }}>
              {current.chaseDesc}
            </p>
          </div>
        </div>

        {/* Chaser */}
        <div
          className="pt-6 border-t-2 flex flex-col justify-between space-y-5"
          style={{
            borderColor: current.chaserNeutral
              ? "var(--ink)"
              : "var(--ok-strong)",
          }}
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium" style={{ color: "var(--ink)" }}>
                Chaser
              </span>
              <span
                className="num font-mono rounded-sm px-2 py-0.5 font-medium"
                style={{
                  backgroundColor: "var(--ok-soft)",
                  color: "var(--ok)",
                }}
              >
                {current.chaserMoves}
              </span>
            </div>

            <div className="space-y-1">
              <div
                className="num text-3xl sm:text-4xl font-medium tracking-tight"
                style={{
                  color: current.chaserNeutral ? "var(--ink)" : "var(--ok)",
                }}
              >
                {current.chaserVal}
              </div>
              <div className="text-xs" style={{ color: "var(--muted)" }}>
                {current.chaserSub}
              </div>
            </div>

            <div
              className="h-1.5 w-full rounded-full overflow-hidden"
              style={{ backgroundColor: "var(--elev)" }}
            >
              <div
                className="h-full rounded-full transition-[width] duration-400 ease-out"
                style={{
                  width: `${current.chaserBarPct}%`,
                  backgroundColor: current.chaserNeutral
                    ? "var(--muted)"
                    : "var(--ok-strong)",
                }}
              />
            </div>

            <p className="text-sm leading-relaxed" style={{ color: "var(--muted)" }}>
              {current.chaserDesc}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
