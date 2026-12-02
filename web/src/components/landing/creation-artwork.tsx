import Image from "next/image";
import { ChaserMark } from "@/components/landing/chaser-mark";
import { ReactiveSymbol } from "@/components/landing/reactive-symbol";

export function CreationArtwork() {
  return (
    <figure className="anim-fade-up anim-delay-3 space-y-4">
      {/* Transparent floating line art directly on the mineral slate / mint canvas */}
      <div className="relative w-full aspect-[1376/608]">
        <Image
          src="/images/chaser-creation-dark.png"
          alt="Minimalist technical line illustration of two hands meeting: Uniswap v4 liquidity range bands behind the left hand and a 3D Reactive Network orbital ring around the right hand, sparking the Chaser symbol in the center."
          width={1376}
          height={608}
          sizes="(max-width: 1152px) 100vw, 1152px"
          loading="eager"
          className="theme-dark-only block h-full w-full object-contain select-none"
        />
        <Image
          src="/images/chaser-creation-light.png"
          alt="Minimalist technical line illustration of two hands meeting: Uniswap v4 liquidity range bands behind the left hand and a 3D Reactive Network orbital ring around the right hand, sparking the Chaser symbol in the center."
          width={1376}
          height={608}
          sizes="(max-width: 1152px) 100vw, 1152px"
          loading="eager"
          className="theme-light-only h-full w-full object-contain select-none"
        />

        <svg
          viewBox="0 0 1376 608"
          className="pointer-events-none absolute inset-0 h-full w-full select-none"
          aria-hidden="true"
        >
          <defs>
            {/* Tapered radial stroke gradient so crisp spark rays fade smoothly into open air */}
            <radialGradient
              id="creation-spark-ray"
              cx="689"
              cy="299"
              r="52"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="32%" stopColor="var(--mark-top)" stopOpacity="0.85" />
              <stop offset="58%" stopColor="var(--mark-mid)" stopOpacity="0.58" />
              <stop offset="100%" stopColor="var(--mark-mid)" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* Center: crisp architectural spark rays + Chaser Step Shift mark */}
          <g stroke="url(#creation-spark-ray)" strokeLinecap="round" fill="none">
            <line x1="689" y1="279" x2="689" y2="249" strokeWidth="1.25" />
            <line x1="689" y1="319" x2="689" y2="349" strokeWidth="1.25" />
            <line x1="676" y1="286" x2="660" y2="270" strokeWidth="1" />
            <line x1="702" y1="286" x2="718" y2="270" strokeWidth="1" />
            <line x1="676" y1="312" x2="660" y2="328" strokeWidth="1" />
            <line x1="702" y1="312" x2="718" y2="328" strokeWidth="1" />
          </g>
          <g transform="translate(668, 278) scale(1.75)">
            <rect x="2" y="13.5" width="12" height="5.5" rx="1.5" fill="var(--mark-bot)" />
            <path d="M12 13.5V10.5" stroke="var(--mark-mid)" strokeWidth="2.2" strokeLinecap="round" />
            <rect x="10" y="5" width="12" height="5.5" rx="1.5" fill="var(--mark-top)" />
          </g>
        </svg>
      </div>

      {/* Open 3-column architectural caption */}
      <figcaption
        className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[var(--border-soft)] border-y text-xs"
        style={{
          borderColor: "var(--border-soft)",
        }}
      >
        <div className="py-3.5 sm:py-4 sm:pr-6 flex items-center gap-2.5">
          <span
            className="inline-flex h-2 w-2 shrink-0 rounded-full"
            style={{ backgroundColor: "#f04a98" }}
            aria-hidden="true"
          />
          <div className="min-w-0">
            <div className="font-semibold" style={{ color: "var(--ink)" }}>
              Uniswap v4 liquidity
            </div>
            <div style={{ color: "var(--muted)" }}>
              Concentrated price bands waiting to earn
            </div>
          </div>
        </div>

        <div className="py-3.5 sm:py-4 sm:px-6 flex items-center gap-2.5">
          <ChaserMark className="h-4 w-4" />
          <div className="min-w-0">
            <div className="font-semibold" style={{ color: "var(--ink)" }}>
              Chaser
            </div>
            <div style={{ color: "var(--muted)" }}>
              Moves your range only on confirmed trends
            </div>
          </div>
        </div>

        <div className="py-3.5 sm:py-4 sm:pl-6 flex items-center gap-2.5">
          <ReactiveSymbol size={16} className="shrink-0" />
          <div className="min-w-0">
            <div className="font-semibold" style={{ color: "var(--ink)" }}>
              Reactive Network
            </div>
            <div style={{ color: "var(--muted)" }}>
              Watches every swap on-chain with zero servers
            </div>
          </div>
        </div>
      </figcaption>
    </figure>
  );
}
