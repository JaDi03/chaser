interface OperationDiagramsProps {
  rangeHalfPct: string;
  confirmSeconds: number;
}

interface Candle {
  o: number;
  c: number;
  h: number;
  l: number;
}

// SVG y-coordinates: smaller y equals higher price.
const IN_RANGE_CANDLES: Candle[] = [
  { o: 82, c: 73, h: 68, l: 87 },
  { o: 73, c: 64, h: 59, l: 77 },
  { o: 64, c: 74, h: 61, l: 80 },
  { o: 74, c: 84, h: 70, l: 91 },
  { o: 84, c: 76, h: 71, l: 89 },
  { o: 76, c: 65, h: 59, l: 80 },
  { o: 65, c: 59, h: 53, l: 70 },
  { o: 59, c: 70, h: 56, l: 76 },
  { o: 70, c: 82, h: 66, l: 89 },
  { o: 82, c: 89, h: 78, l: 96 },
  { o: 89, c: 77, h: 72, l: 93 },
  { o: 77, c: 68, h: 62, l: 82 },
  { o: 68, c: 74, h: 64, l: 80 },
  { o: 74, c: 65, h: 59, l: 77 },
];

const NOISE_CANDLES: Candle[] = [
  { o: 68, c: 61, h: 56, l: 73 },
  { o: 61, c: 69, h: 58, l: 75 },
  { o: 69, c: 78, h: 65, l: 85 },
  { o: 78, c: 96, h: 75, l: 104 },
  { o: 96, c: 103, h: 92, l: 118 },
  { o: 103, c: 93, h: 88, l: 114 },
  { o: 93, c: 81, h: 76, l: 97 },
  { o: 81, c: 71, h: 65, l: 85 },
  { o: 71, c: 63, h: 57, l: 75 },
  { o: 63, c: 70, h: 59, l: 76 },
  { o: 70, c: 62, h: 56, l: 74 },
  { o: 62, c: 68, h: 58, l: 74 },
  { o: 68, c: 59, h: 54, l: 72 },
  { o: 59, c: 64, h: 55, l: 69 },
];

const TREND_CANDLES: Candle[] = [
  { o: 109, c: 101, h: 96, l: 114 },
  { o: 101, c: 92, h: 87, l: 105 },
  { o: 92, c: 78, h: 73, l: 95 },
  { o: 78, c: 63, h: 58, l: 81 },
  { o: 63, c: 47, h: 43, l: 67 },
  { o: 47, c: 33, h: 28, l: 50 },
  { o: 33, c: 28, h: 23, l: 37 },
  { o: 28, c: 34, h: 25, l: 38 },
  { o: 36, c: 47, h: 35, l: 52 },
  { o: 47, c: 58, h: 43, l: 63 },
  { o: 58, c: 50, h: 45, l: 62 },
  { o: 50, c: 60, h: 47, l: 66 },
  { o: 60, c: 53, h: 47, l: 64 },
  { o: 53, c: 48, h: 43, l: 57 },
];

function ChartGrid() {
  return (
    <g aria-hidden="true">
      <line x1="12" y1="32" x2="268" y2="32" stroke="var(--chart-grid)" strokeWidth="1" />
      <line x1="12" y1="62" x2="268" y2="62" stroke="var(--chart-grid)" strokeWidth="1" />
      <line x1="12" y1="92" x2="268" y2="92" stroke="var(--chart-grid)" strokeWidth="1" />
      <line x1="12" y1="122" x2="268" y2="122" stroke="var(--chart-grid)" strokeWidth="1" />
      <line x1="64" y1="14" x2="64" y2="144" stroke="var(--chart-grid)" strokeOpacity="0.55" strokeWidth="1" />
      <line x1="124" y1="14" x2="124" y2="144" stroke="var(--chart-grid)" strokeOpacity="0.55" strokeWidth="1" />
      <line x1="184" y1="14" x2="184" y2="144" stroke="var(--chart-grid)" strokeOpacity="0.55" strokeWidth="1" />
      <line x1="244" y1="14" x2="244" y2="144" stroke="var(--chart-grid)" strokeOpacity="0.55" strokeWidth="1" />
    </g>
  );
}

function CandlestickSeries({ candles }: { candles: Candle[] }) {
  return (
    <g>
      {candles.map((candle, idx) => {
        const x = 16 + idx * 18;
        const cx = x + 3.5;
        const bull = candle.c < candle.o;
        const color = bull ? "var(--ok)" : "var(--neg)";
        const top = Math.min(candle.o, candle.c);
        const height = Math.max(3, Math.abs(candle.c - candle.o));
        return (
          <g key={idx}>
            <line
              x1={cx}
              y1={candle.h}
              x2={cx}
              y2={candle.l}
              stroke={color}
              strokeWidth="1.25"
              strokeLinecap="round"
              strokeOpacity={bull ? 0.92 : 0.84}
            />
            <rect
              x={x}
              y={top}
              width="7"
              height={height}
              rx="1.2"
              fill={color}
              fillOpacity={bull ? 0.9 : 0.78}
              stroke={color}
              strokeWidth="0.75"
            />
          </g>
        );
      })}
    </g>
  );
}

export function OperationDiagrams({
  rangeHalfPct,
  confirmSeconds,
}: OperationDiagramsProps) {
  return (
    <section
      id="how-it-moves"
      className="scroll-mt-20 mx-auto max-w-6xl px-4 sm:px-6 py-16 sm:py-22 space-y-10"
      style={{ borderTop: "1px solid var(--border-soft)" }}
    >
      <div className="max-w-2xl space-y-3">
        <div className="chaser-kicker">How it moves</div>
        <h2 className="text-2xl sm:text-4xl font-medium tracking-[-0.022em] leading-tight">
          How Chaser reacts to every market move.
        </h2>
        <p
          className="text-sm sm:text-base leading-relaxed"
          style={{ color: "var(--muted)" }}
        >
          Fixed {rangeHalfPct} band with a one-width trigger buffer. Your position stays untouched through sideways chop and moves only when a real trend holds past {confirmSeconds} s (900 s on mainnet).
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-8 lg:gap-9">
        {/* Panel 1: In range */}
        <div className="flex flex-col space-y-4">
          <div className="space-y-3.5">
            <div className="flex items-center justify-between gap-2 font-mono text-xs">
              <span className="font-medium" style={{ color: "var(--muted)" }}>
                In range
              </span>
              <span
                className="inline-flex items-center gap-1.5 rounded-sm px-2 py-0.5 font-medium"
                style={{
                  backgroundColor: "var(--orb-icon-in-bg)",
                  color: "var(--orb-cyan)",
                }}
              >
                <span
                  className="inline-flex h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: "var(--orb-cyan)" }}
                />
                <span>Earning fees</span>
              </span>
            </div>

            <div
              className="border-y py-2.5"
              style={{
                borderColor: "var(--border-soft)",
              }}
            >
              <svg
                viewBox="0 0 280 156"
                className="block w-full select-none"
                role="img"
                aria-label="Candlestick chart showing price oscillating inside the active earning band while collecting swap fees"
              >
                <defs>
                  <linearGradient id="p1-band" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--range-fill-top)" />
                    <stop offset="100%" stopColor="var(--range-fill-bot)" />
                  </linearGradient>
                </defs>

                <ChartGrid />

                <line x1="12" y1="18" x2="268" y2="18" stroke="var(--trigger-line)" strokeWidth="1.2" strokeDasharray="4 4" />
                <line x1="12" y1="134" x2="268" y2="134" stroke="var(--trigger-line)" strokeWidth="1.2" strokeDasharray="4 4" />

                <rect x="12" y="48" width="256" height="56" rx="3" fill="url(#p1-band)" />
                <line x1="12" y1="48" x2="268" y2="48" stroke="var(--range-edge)" strokeWidth="1.6" />
                <line x1="12" y1="104" x2="268" y2="104" stroke="var(--range-edge)" strokeWidth="1.6" />

                <text x="14" y="40" fill="var(--range-edge)" fontSize="11" fontWeight="600">
                  Earning band ({rangeHalfPct})
                </text>

                <CandlestickSeries candles={IN_RANGE_CANDLES} />

                <line
                  x1="259"
                  y1="65"
                  x2="268"
                  y2="65"
                  stroke="var(--range-edge)"
                  strokeWidth="1.5"
                />
              </svg>
            </div>
          </div>

          <div className="space-y-1.5 pt-1">
            <h3 className="text-base font-medium tracking-tight">
              Earns inside your {rangeHalfPct} band
            </h3>
            <p className="text-xs sm:text-sm leading-relaxed" style={{ color: "var(--muted)" }}>
              Your Uniswap v4 position collects swap fees while price stays inside the band, with zero maintenance.
            </p>
          </div>
        </div>

        {/* Panel 2: Brief dip outside range, noise ignored */}
        <div className="flex flex-col space-y-4">
          <div className="space-y-3.5">
            <div className="flex items-center justify-between gap-2 font-mono text-xs">
              <span className="font-medium" style={{ color: "var(--muted)" }}>
                Brief exit
              </span>
              <span
                className="inline-flex items-center rounded-sm px-2 py-0.5 font-medium"
                style={{
                  backgroundColor: "var(--orb-icon-out-bg)",
                  color: "var(--orb-lilac)",
                }}
              >
                0 callbacks, noise ignored
              </span>
            </div>

            <div
              className="border-y py-2.5"
              style={{
                borderColor: "var(--border-soft)",
              }}
            >
              <svg
                viewBox="0 0 280 156"
                className="block w-full select-none"
                role="img"
                aria-label="Candlestick chart showing a sharp lower wick exiting the range without touching the amber trigger line before recovering"
              >
                <defs>
                  <linearGradient id="p2-band" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--range-fill-top)" />
                    <stop offset="100%" stopColor="var(--range-fill-bot)" />
                  </linearGradient>
                </defs>

                <ChartGrid />

                <line x1="12" y1="18" x2="268" y2="18" stroke="var(--trigger-line)" strokeWidth="1.2" strokeDasharray="4 4" />
                <line x1="12" y1="124" x2="268" y2="124" stroke="var(--warn)" strokeWidth="1.5" strokeDasharray="5 4" />

                <rect x="12" y="44" width="256" height="46" rx="3" fill="url(#p2-band)" />
                <line x1="12" y1="44" x2="268" y2="44" stroke="var(--range-edge)" strokeWidth="1.6" />
                <line x1="12" y1="90" x2="268" y2="90" stroke="var(--range-edge)" strokeWidth="1.6" />

                <CandlestickSeries candles={NOISE_CANDLES} />

                <circle
                  cx="91.5"
                  cy="118"
                  r="3.2"
                  fill="none"
                  stroke="var(--orb-lilac)"
                  strokeWidth="1.5"
                />

                <text
                  x="266"
                  y="142"
                  textAnchor="end"
                  fill="var(--warn)"
                  fontSize="11"
                  fontWeight="600"
                >
                  Trigger untouched
                </text>
              </svg>
            </div>
          </div>

          <div className="space-y-1.5 pt-1">
            <h3 className="text-base font-medium tracking-tight">
              Ignores sideways noise
            </h3>
            <p className="text-xs sm:text-sm leading-relaxed" style={{ color: "var(--muted)" }}>
              When price exits briefly and reverses before reaching the trigger line, Chaser does nothing and avoids whipsaw loss.
            </p>
          </div>
        </div>

        {/* Panel 3: Confirmed trend shifts range next to spot with 0 swaps */}
        <div className="flex flex-col space-y-4">
          <div className="space-y-3.5">
            <div className="flex items-center justify-between gap-2 font-mono text-xs">
              <span className="font-medium" style={{ color: "var(--muted)" }}>
                Confirmed trend
              </span>
              <span
                className="inline-flex items-center rounded-sm px-2 py-0.5 font-medium"
                style={{
                  backgroundColor: "var(--ok-soft)",
                  color: "var(--ok)",
                }}
              >
                Moved with 0 swaps
              </span>
            </div>

            <div
              className="border-y py-2.5"
              style={{
                borderColor: "var(--border-soft)",
              }}
            >
              <svg
                viewBox="0 0 280 156"
                className="block w-full select-none"
                role="img"
                aria-label="Candlestick chart showing sustained breakout candles holding above the trigger line before Reactive shifts the range next to price with zero swaps"
              >
                <defs>
                  <linearGradient id="p3-new-band" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--ok-strong)" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="var(--ok-strong)" stopOpacity="0.08" />
                  </linearGradient>
                </defs>

                <ChartGrid />

                <line x1="12" y1="42" x2="155" y2="42" stroke="var(--warn)" strokeWidth="1.5" strokeDasharray="4 4" />

                <rect
                  x="12"
                  y="84"
                  width="143"
                  height="40"
                  rx="3"
                  fill="var(--prev-fill)"
                  stroke="var(--prev-edge)"
                  strokeWidth="1.2"
                  strokeDasharray="3 3"
                />
                <text x="16" y="140" fill="var(--faint)" fontSize="10.5" fontWeight="500">
                  Old band
                </text>

                <rect x="155" y="40" width="113" height="40" rx="3" fill="url(#p3-new-band)" />
                <line x1="155" y1="40" x2="268" y2="40" stroke="var(--ok)" strokeWidth="1.75" />
                <line x1="155" y1="80" x2="268" y2="80" stroke="var(--ok)" strokeWidth="1.75" />

                <line
                  x1="155"
                  y1="14"
                  x2="155"
                  y2="144"
                  stroke="var(--ok)"
                  strokeOpacity="0.8"
                  strokeWidth="1.4"
                  strokeDasharray="3 3"
                />

                <CandlestickSeries candles={TREND_CANDLES} />

                <circle
                  cx="155"
                  cy="34"
                  r="3.8"
                  fill="var(--ok)"
                  stroke="var(--bg)"
                  strokeWidth="1.6"
                />
                <text
                  x="162"
                  y="26"
                  fill="var(--ok)"
                  fontSize="11"
                  fontWeight="600"
                >
                  New band, 0 swaps
                </text>
              </svg>
            </div>
          </div>

          <div className="space-y-1.5 pt-1">
            <h3 className="text-base font-medium tracking-tight">
              Moves single-sided with 0 swaps
            </h3>
            <p className="text-xs sm:text-sm leading-relaxed" style={{ color: "var(--muted)" }}>
              After a confirmed breakout, Reactive alerts your vault to close the old range and open a new one right next to price using the token it already holds.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
