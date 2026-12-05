import type { ReactNode } from "react";
import {
  LaunchAppButton,
  type DeployedLink,
} from "@/components/landing/launch-app-action";

interface LandingHeroProps {
  appUrl: string | null;
  contracts: DeployedLink[];
  artwork: ReactNode;
}

export function LandingHero({
  appUrl,
  contracts,
  artwork,
}: LandingHeroProps) {
  return (
    <section className="relative w-full pt-10 sm:pt-14 pb-12 sm:pb-16">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 space-y-8">
        {/* Left-Aligned Institutional Hero + Compact Verification Strip */}
        <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-8 text-left">
          <div className="max-w-2xl">
            <h1 className="anim-fade-up text-3xl sm:text-5xl md:text-[52px] font-medium tracking-[-0.028em] leading-[1.05]">
              Keep your liquidity earning when the market moves.
            </h1>

            <p
              className="anim-fade-up anim-delay-1 mt-4 max-w-xl text-sm sm:text-base leading-relaxed"
              style={{ color: "var(--muted)" }}
            >
              Provide liquidity on Uniswap v4 without watching ranges all day. Concentrated positions stop earning the moment price leaves your range. Chaser uses Reactive Network to watch the pool on-chain and move your vault automatically on confirmed trends, with zero servers and zero swaps.
            </p>

            <div className="anim-fade-up anim-delay-2 mt-7 flex flex-wrap items-center gap-3">
              <LaunchAppButton
                appUrl={appUrl}
                contracts={contracts}
                className="h-11 rounded-md px-5 text-sm"
              >
                Launch App
              </LaunchAppButton>

              <a
                href="#why-reactive"
                className="chaser-btn inline-flex h-11 items-center justify-center rounded-md px-5 text-sm font-medium"
              >
                Why Reactive Network
              </a>
            </div>
          </div>

          <dl
            className="anim-fade-up anim-delay-2 grid grid-cols-3 gap-5 sm:gap-7 pt-5 lg:pt-0 lg:pl-7 shrink-0"
            style={{ borderColor: "var(--border-soft)" }}
          >
            <div className="flex flex-col justify-between pt-0 lg:pl-0">
              <dt className="font-mono text-xs" style={{ color: "var(--faint)" }}>
                Swaps to move
              </dt>
              <dd className="num mt-1 text-xl sm:text-2xl font-medium tracking-tight">
                0
              </dd>
            </div>
            <div className="flex flex-col justify-between">
              <dt className="font-mono text-xs" style={{ color: "var(--faint)" }}>
                Servers to run
              </dt>
              <dd className="num mt-1 text-xl sm:text-2xl font-medium tracking-tight">
                0
              </dd>
            </div>
            <div className="flex flex-col justify-between">
              <dt className="font-mono text-xs" style={{ color: "var(--faint)" }}>
                Who can withdraw
              </dt>
              <dd className="num mt-1 text-xl sm:text-2xl font-medium tracking-tight">
                You
              </dd>
            </div>
          </dl>
        </div>

        {/* Panoramic Transparent Centerpiece Artwork */}
        {artwork}
      </div>
    </section>
  );
}
