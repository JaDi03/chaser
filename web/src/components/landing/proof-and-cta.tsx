import { ReactiveSymbol } from "@/components/landing/reactive-symbol";
import {
  LaunchAppButton,
  type DeployedLink,
} from "@/components/landing/launch-app-action";

// each line is a check of ChaserVault or ChaserFactory, listed with its code in the README
const SAFETY = [
  {
    title: "Your own vault",
    body: "Every user gets a separate vault. Funds are never pooled, and only you can withdraw.",
  },
  {
    title: "Withdraw any time",
    body: "Take everything out whenever you want, even if the automation stops. You can also pause the automation.",
  },
  {
    title: "Moving never trades",
    body: "A move only takes your liquidity out and puts it back next to the price. Your tokens are not sold to do it.",
  },
  {
    title: "No server to trust",
    body: "Reactive Network watches the pool on-chain. There is no bot or server holding a key to your vault.",
  },
] as const;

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
      id="safety"
      className="scroll-mt-20 mx-auto max-w-6xl px-4 sm:px-6 py-16 sm:py-22 space-y-14 sm:space-y-16"
    >
      <div className="space-y-8">
        <div className="max-w-2xl space-y-3">
          <h2 className="text-2xl sm:text-4xl font-medium tracking-[-0.022em] leading-tight">
            Your liquidity stays yours.
          </h2>
          <p className="text-sm sm:text-base leading-relaxed" style={{ color: "var(--muted)" }}>
            Chaser only moves your position. Your funds stay in your own vault, and you can always take them back.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-8 gap-y-8 text-sm">
          {SAFETY.map((item) => (
            <div key={item.title} className="space-y-1.5">
              <h3 className="text-base font-medium tracking-tight">{item.title}</h3>
              <p className="leading-relaxed" style={{ color: "var(--muted)" }}>
                {item.body}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Open Architectural Closing CTA on Uniform Canvas */}
      <div className="pt-6 sm:pt-8 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6 text-left">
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
            See the live pool and its vaults without connecting a wallet, or get free test tokens and watch a vault move by itself in about a minute.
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
