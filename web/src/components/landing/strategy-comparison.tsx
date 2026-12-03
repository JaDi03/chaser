interface Approach {
  name: string;
  headline: string;
  accent: string;
  rows: Array<{ label: string; value: string }>;
}

const APPROACHES: Approach[] = [
  {
    name: "Static position",
    headline: "Waits",
    accent: "var(--border-strong)",
    rows: [
      {
        label: "When the price leaves the range",
        value: "Stops earning until the price comes back, if it does.",
      },
      { label: "Cost of a move", value: "Your time: you move it by hand." },
      { label: "Trades a bot can attack", value: "None, because it never moves." },
      { label: "Who runs it", value: "You, watching the market." },
    ],
  },
  {
    name: "Swap rebalancers",
    headline: "Recenter by trading",
    accent: "var(--warn)",
    rows: [
      {
        label: "When the price leaves the range",
        value: "Sells part of what the position holds to recenter on the price.",
      },
      {
        label: "Cost of a move",
        value: "Pool fee plus price impact on every move, growing with position size.",
      },
      {
        label: "Trades a bot can attack",
        value: "Every rebalance is a swap that can be sandwiched.",
      },
      { label: "Who runs it", value: "A keeper server that has to stay online." },
    ],
  },
  {
    name: "Chaser",
    headline: "Moves without trading",
    accent: "var(--ok-strong)",
    rows: [
      {
        label: "When the price leaves the range",
        value:
          "Once a trend holds past the trigger line, places the token it holds in a range right next to the price.",
      },
      { label: "Cost of a move", value: "Gas only, about the same for any position size." },
      {
        label: "Trades a bot can attack",
        value:
          "None in the move. The trigger is protected by a confirmation window and a live price check.",
      },
      { label: "Who runs it", value: "Reactive Network, from the pool's own events. No server." },
    ],
  },
];

export function StrategyComparison() {
  return (
    <section
      id="comparison"
      className="scroll-mt-20 mx-auto max-w-6xl px-4 sm:px-6 py-16 sm:py-22 space-y-8"
      style={{ borderTop: "1px solid var(--border-soft)" }}
    >
      <div className="max-w-2xl space-y-3">
        <div className="chaser-kicker">How it compares</div>
        <h2 className="text-2xl sm:text-4xl font-medium tracking-[-0.022em] leading-tight">
          Three ways to handle a range the price has left.
        </h2>
        <p className="text-sm sm:text-base leading-relaxed" style={{ color: "var(--muted)" }}>
          A concentrated position only earns while the price is inside its range. What happens after a trend decides
          how much it keeps earning and what it costs to keep up.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-8 md:gap-10">
        {APPROACHES.map((approach) => (
          <div
            key={approach.name}
            className="pt-6 border-t-2 space-y-5"
            style={{ borderColor: approach.accent }}
          >
            <div className="space-y-1">
              <div className="text-xs font-medium" style={{ color: "var(--muted)" }}>
                {approach.name}
              </div>
              <div className="text-2xl sm:text-3xl font-medium tracking-tight">{approach.headline}</div>
            </div>
            <dl className="space-y-4">
              {approach.rows.map((row) => (
                <div key={row.label} className="space-y-1">
                  <dt className="font-mono text-xs" style={{ color: "var(--faint)" }}>
                    {row.label}
                  </dt>
                  <dd className="text-sm leading-relaxed" style={{ color: "var(--ink)" }}>
                    {row.value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>

      <p className="max-w-2xl text-sm leading-relaxed" style={{ color: "var(--muted)" }}>
        The tradeoff: in a straight trend with no pullback, Chaser&apos;s new range sits on the far side of the price and
        earns nothing until the price comes back into it. A swap rebalancer stays in range there, at the costs above.
      </p>
    </section>
  );
}
