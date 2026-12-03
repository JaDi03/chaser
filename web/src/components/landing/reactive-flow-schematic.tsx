"use client";

import { useId, useState, type ReactElement } from "react";
import {
  Activity,
  LockKeyholeOpen,
  Radio,
  RefreshCw,
  SlidersHorizontal,
  Timer,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { ReactiveSymbol } from "@/components/landing/reactive-symbol";

interface FlowNode {
  id: string;
  side: "in" | "out";
  row: "top" | "mid" | "bottom";
  name: string;
  pillLabel: string;
  badge: string;
  metricLabel: string;
  metricValue: string;
  secondaryLabel: string;
  secondaryValue: string;
  description: string;
  anchor: { x: number; y: number };
  ringPoint: { x: number; y: number };
  curvePath: string;
  pulseDur: number;
  pulseBegin: string;
  icon: (props: { className?: string }) => ReactElement;
}

export interface ReactiveFlowSchematicProps {
  rangeHalfPct: string;
  widthTicks: number;
  confirmSeconds: number;
  maxDeviationTicks: number;
  reserveEth: string;
  maxVaults: number;
}

function buildFlowNodes(props: ReactiveFlowSchematicProps): FlowNode[] {
  // Center Reactive symbol at (500, 195) inside 1000x410 viewBox.
  // Outer orbital ring r = 78 -> intersections at dy = ±28 -> dx = 73 -> x = 427 / 573; dy = 0 -> x = 422 / 578.
  return [
    {
      id: "pool-swaps",
      side: "in",
      row: "top",
      name: "Uniswap v4 Pool",
      pillLabel: "Uniswap v4 Pool",
      badge: "Watched",
      metricLabel: "Tracks",
      metricValue: "Every pool swap",
      secondaryLabel: "Shared cost",
      secondaryValue: "$0.0000214 / swap",
      description:
        "One shared Reactive watcher tracks live swaps on the pool for every active vault, with no external server.",
      anchor: { x: 270, y: 78 },
      ringPoint: { x: 427, y: 167 },
      curvePath: "M 270 78 C 348 78, 356 167, 427 167",
      pulseDur: 3.1,
      pulseBegin: "0s",
      icon: (p) => <Activity className={p.className} />,
    },
    {
      id: "distance-rule",
      side: "in",
      row: "mid",
      name: "Distance Rule",
      pillLabel: `${props.rangeHalfPct} Trigger`,
      badge: "Filter",
      metricLabel: "Band width",
      metricValue: `${props.rangeHalfPct} (${props.widthTicks} ticks)`,
      secondaryLabel: "Move line",
      secondaryValue: "1x width past edge",
      description:
        "Price must cross one full range width past your band edge before any move is considered.",
      anchor: { x: 235, y: 195 },
      ringPoint: { x: 422, y: 195 },
      curvePath: "M 235 195 C 310 195, 352 195, 422 195",
      pulseDur: 3.4,
      pulseBegin: "0.45s",
      icon: (p) => <SlidersHorizontal className={p.className} />,
    },
    {
      id: "hold-timer",
      side: "in",
      row: "bottom",
      name: "Trend Timer",
      pillLabel: "Hold Timer",
      badge: "Anti-wick",
      metricLabel: "Testnet hold",
      metricValue: `${props.confirmSeconds} s`,
      secondaryLabel: "Mainnet hold",
      secondaryValue: "900 s",
      description:
        "Short price spikes that bounce back before the timer ends do nothing and trigger zero moves.",
      anchor: { x: 270, y: 312 },
      ringPoint: { x: 427, y: 223 },
      curvePath: "M 270 312 C 348 312, 356 223, 427 223",
      pulseDur: 3.25,
      pulseBegin: "0.9s",
      icon: (p) => <Timer className={p.className} />,
    },
    {
      id: "callback-proxy",
      side: "out",
      row: "top",
      name: "Reactive Alert",
      pillLabel: "Reactive Alert",
      badge: "Cross-chain",
      metricLabel: "Delivery",
      metricValue: "2 to 4 s",
      secondaryLabel: "Batching",
      secondaryValue: "Up to 8 vaults",
      description:
        "Once a trend holds, Reactive sends a verified alert straight to Unichain without any off-chain bot.",
      anchor: { x: 730, y: 78 },
      ringPoint: { x: 573, y: 167 },
      curvePath: "M 573 167 C 644 167, 652 78, 730 78",
      pulseDur: 3.05,
      pulseBegin: "0.25s",
      icon: (p) => <Radio className={p.className} />,
    },
    {
      id: "vault-move",
      side: "out",
      row: "mid",
      name: "Your Vault",
      pillLabel: "Your Vault",
      badge: "Single-sided",
      metricLabel: "Swaps used",
      metricValue: "0 swaps",
      secondaryLabel: "Live price check",
      secondaryValue: `±${props.maxDeviationTicks} ticks max`,
      description:
        "Your vault rechecks the live pool price itself, closes the idle range, and opens a fresh single-sided band.",
      anchor: { x: 765, y: 195 },
      ringPoint: { x: 578, y: 195 },
      curvePath: "M 578 195 C 648 195, 690 195, 765 195",
      pulseDur: 3.3,
      pulseBegin: "0.7s",
      icon: (p) => <RefreshCw className={p.className} />,
    },
    {
      id: "owner-exit",
      side: "out",
      row: "bottom",
      name: "Owner Control",
      pillLabel: "Owner Exit",
      badge: "Self-custody",
      metricLabel: "Gas reserve",
      metricValue: props.reserveEth,
      secondaryLabel: "Pool limit",
      secondaryValue: `${props.maxVaults} vaults`,
      description:
        "Your wallet owns your vault contract. Pause automation or withdraw 100% of your tokens at any time.",
      anchor: { x: 730, y: 312 },
      ringPoint: { x: 573, y: 223 },
      curvePath: "M 573 223 C 644 223, 652 312, 730 312",
      pulseDur: 3.45,
      pulseBegin: "1.1s",
      icon: (p) => <LockKeyholeOpen className={p.className} />,
    },
  ];
}

function OrbitalFlowSvg({
  nodes,
  activeNodeId,
}: {
  nodes: FlowNode[];
  activeNodeId: string;
}) {
  const inGradId = useId();
  const outGradId = useId();
  const ringGradId = useId();

  return (
    <svg
      viewBox="0 0 1000 410"
      className="pointer-events-none absolute inset-0 hidden md:block h-full w-full select-none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient
          id={inGradId}
          x1="225"
          y1="195"
          x2="430"
          y2="195"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="var(--orb-cyan)" />
          <stop offset="50%" stopColor="var(--orb-indigo)" />
          <stop offset="100%" stopColor="var(--orb-lilac)" />
        </linearGradient>

        <linearGradient
          id={outGradId}
          x1="570"
          y1="195"
          x2="775"
          y2="195"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="var(--orb-lilac)" />
          <stop offset="50%" stopColor="var(--orb-indigo)" />
          <stop offset="100%" stopColor="var(--orb-cyan)" />
        </linearGradient>

        <linearGradient
          id={ringGradId}
          x1="422"
          y1="117"
          x2="578"
          y2="273"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="var(--orb-cyan)" stopOpacity="0.65" />
          <stop offset="50%" stopColor="var(--orb-indigo)" stopOpacity="0.50" />
          <stop offset="100%" stopColor="var(--orb-lilac)" stopOpacity="0.72" />
        </linearGradient>
      </defs>

      {/* Crisp Concentric Engineering Rings */}
      <circle
        cx="500"
        cy="195"
        r="56"
        fill="none"
        stroke="var(--border)"
        strokeWidth="1"
      />
      <circle
        cx="500"
        cy="195"
        r="67"
        fill="none"
        stroke="var(--border-strong)"
        strokeWidth="1"
        strokeDasharray="3 6"
        className="anim-orb-spin"
      />
      <circle
        cx="500"
        cy="195"
        r="78"
        fill="none"
        stroke={`url(#${ringGradId})`}
        strokeWidth="1.5"
      />

      {/* Crisp Vector Conduits + Single Disciplined Traveling Signal */}
      {nodes.map((node) => {
        const isActive = activeNodeId === node.id;
        const gradRef = node.side === "in" ? `url(#${inGradId})` : `url(#${outGradId})`;
        const nodeColor = node.side === "in" ? "var(--orb-cyan)" : "var(--orb-lilac)";
        const dur = `${isActive ? (node.pulseDur * 0.65).toFixed(2) : node.pulseDur}s`;

        return (
          <g key={node.id}>
            <path
              d={node.curvePath}
              fill="none"
              stroke={gradRef}
              strokeOpacity={isActive ? 1 : 0.68}
              strokeWidth={isActive ? "2.4" : "1.5"}
              strokeLinecap="round"
            />

            <circle
              className="circuit-pulse"
              r={isActive ? "4.2" : "3.2"}
              fill={nodeColor}
              stroke="var(--bg)"
              strokeWidth="1.5"
              opacity="0"
            >
              <animate
                attributeName="opacity"
                values="0;1;1;0"
                keyTimes="0;0.08;0.92;1"
                dur={dur}
                begin={node.pulseBegin}
                repeatCount="indefinite"
              />
              <animateMotion
                path={node.curvePath}
                dur={dur}
                begin={node.pulseBegin}
                repeatCount="indefinite"
              />
            </circle>

            <circle
              cx={node.ringPoint.x}
              cy={node.ringPoint.y}
              r={isActive ? "4.2" : "3.2"}
              fill={nodeColor}
              stroke="var(--bg)"
              strokeWidth="1.5"
            />

            <circle
              cx={node.anchor.x}
              cy={node.anchor.y}
              r={isActive ? "4" : "3"}
              fill={nodeColor}
              stroke="var(--bg)"
              strokeWidth="1.5"
            />
          </g>
        );
      })}
    </svg>
  );
}

export function ReactiveFlowSchematic(props: ReactiveFlowSchematicProps) {
  const nodes = buildFlowNodes(props);
  const [selectedNodeId, setSelectedNodeId] = useState<string>("pool-swaps");

  const activeNode =
    nodes.find((n) => n.id === selectedNodeId) ?? nodes[0];
  const inNodes = nodes.filter((n) => n.side === "in");
  const outNodes = nodes.filter((n) => n.side === "out");

  return (
    <div
      id="flow"
      className="scroll-mt-20 relative w-full border-y"
      style={{ borderColor: "var(--border-soft)" }}
    >
      {/* Clean Schematic Header Strip */}
      <div
        className="hidden md:flex items-center justify-between py-3 font-mono text-xs"
        style={{
          borderBottom: "1px solid var(--border-soft)",
          color: "var(--muted)",
        }}
      >
        <span className="inline-flex items-center gap-2 font-medium">
          <span
            className="h-2 w-2 rounded-full"
            style={{ backgroundColor: "var(--orb-cyan)" }}
          />
          <span>Watched on Unichain</span>
        </span>
        <span style={{ color: "var(--faint)" }}>
          Select any step to inspect how Reactive moves a vault
        </span>
        <span className="inline-flex items-center gap-2 font-medium">
          <span>Executed on Chaser</span>
          <span
            className="h-2 w-2 rounded-full"
            style={{ backgroundColor: "var(--orb-lilac)" }}
          />
        </span>
      </div>

      {/* Clean Open Schematic Canvas Directly on Page Background */}
      <div className="w-full py-6 md:py-3 flex flex-col items-center justify-center">
        <div className="relative w-full md:max-w-[1000px] md:aspect-[1000/410] flex flex-col items-center justify-center">
          <OrbitalFlowSvg nodes={nodes} activeNodeId={activeNode.id} />

          {/* 6 Crisp Interactive Schematic Nodes (Desktop) */}
          {nodes.map((node) => {
            const Icon = node.icon;
            const isActive = activeNode.id === node.id;
            const anchorLeftPct = (node.anchor.x / 1000) * 100;
            const anchorTopPct = (node.anchor.y / 410) * 100;
            const sideColor =
              node.side === "in" ? "var(--orb-cyan)" : "var(--orb-lilac)";

            return (
              <div
                key={node.id}
                style={{
                  left: `${anchorLeftPct}%`,
                  top: `${anchorTopPct}%`,
                }}
                className={cn(
                  "hidden md:block absolute -translate-y-1/2 z-20",
                  node.side === "in" ? "-translate-x-full pr-1.5" : "pl-1.5"
                )}
              >
                <button
                  type="button"
                  onMouseEnter={() => setSelectedNodeId(node.id)}
                  onFocus={() => setSelectedNodeId(node.id)}
                  onClick={() => setSelectedNodeId(node.id)}
                  aria-pressed={isActive}
                  className={cn(
                    "inline-flex items-center gap-2.5 rounded-md px-3 py-2 font-mono text-xs font-medium tracking-[-0.02em] whitespace-nowrap transition-colors duration-150 cursor-pointer",
                    node.side === "out" && "flex-row-reverse"
                  )}
                  style={{
                    backgroundColor: isActive
                      ? "var(--orb-pill-active-bg)"
                      : "var(--orb-pill-bg)",
                    border: isActive
                      ? `1px solid ${sideColor}`
                      : "1px solid var(--border)",
                    color: "var(--ink)",
                  }}
                >
                  <span
                    className="flex h-6 w-6 items-center justify-center rounded-md shrink-0"
                    style={{
                      backgroundColor:
                        node.side === "in"
                          ? "var(--orb-icon-in-bg)"
                          : "var(--orb-icon-out-bg)",
                      color: sideColor,
                    }}
                  >
                    <Icon className="h-3.5 w-3.5" />
                  </span>
                  <span>{node.pillLabel}</span>
                </button>
              </div>
            );
          })}

          {/* Center Official Reactive Network Symbol dead-centered at (500, 195) */}
          <div className="relative md:absolute md:left-1/2 md:top-[47.56%] md:-translate-x-1/2 md:-translate-y-1/2 z-20 flex items-center justify-center py-2 md:py-0">
            <ReactiveSymbol size={88} className="relative z-10 block" />
          </div>

          {/* Clean Hub Caption below the outer r=78 orbital ring */}
          <div className="md:absolute md:left-1/2 md:top-[73%] md:-translate-x-1/2 z-20 text-center">
            <div className="text-xs font-semibold tracking-tight">
              Reactive Network
            </div>
            <div className="text-xs" style={{ color: "var(--muted)" }}>
              Shared on-chain watcher
            </div>
          </div>
        </div>

        {/* Mobile Grouped Node Selector (< md): Inputs Left, Execution Right */}
        <div className="md:hidden w-full mt-5 grid grid-cols-2 gap-3 text-left">
          <div className="space-y-1.5">
            <div className="text-xs font-medium" style={{ color: "var(--faint)" }}>
              Watched on Unichain
            </div>
            {inNodes.map((node) => {
              const Icon = node.icon;
              const selected = node.id === activeNode.id;
              return (
                <button
                  key={node.id}
                  type="button"
                  onClick={() => setSelectedNodeId(node.id)}
                  aria-pressed={selected}
                  className="w-full flex items-center gap-2 rounded-md px-2.5 py-2 font-mono text-xs font-medium tracking-[-0.02em] transition-colors cursor-pointer"
                  style={{
                    backgroundColor: selected
                      ? "var(--orb-pill-active-bg)"
                      : "var(--surface)",
                    border: selected
                      ? "1px solid var(--orb-cyan)"
                      : "1px solid var(--border)",
                    color: selected ? "var(--ink)" : "var(--muted)",
                  }}
                >
                  <span className="shrink-0" style={{ color: "var(--orb-cyan)" }}>
                    <Icon className="h-3.5 w-3.5" />
                  </span>
                  <span className="truncate">{node.pillLabel}</span>
                </button>
              );
            })}
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-medium" style={{ color: "var(--faint)" }}>
              Executed on Chaser
            </div>
            {outNodes.map((node) => {
              const Icon = node.icon;
              const selected = node.id === activeNode.id;
              return (
                <button
                  key={node.id}
                  type="button"
                  onClick={() => setSelectedNodeId(node.id)}
                  aria-pressed={selected}
                  className="w-full flex items-center gap-2 rounded-md px-2.5 py-2 font-mono text-xs font-medium tracking-[-0.02em] transition-colors cursor-pointer"
                  style={{
                    backgroundColor: selected
                      ? "var(--orb-pill-active-bg)"
                      : "var(--surface)",
                    border: selected
                      ? "1px solid var(--orb-lilac)"
                      : "1px solid var(--border)",
                    color: selected ? "var(--ink)" : "var(--muted)",
                  }}
                >
                  <span className="shrink-0" style={{ color: "var(--orb-lilac)" }}>
                    <Icon className="h-3.5 w-3.5" />
                  </span>
                  <span className="truncate">{node.pillLabel}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Persistent Bottom Inspector Bar (Desktop + Mobile, Zero Occlusion) */}
      <div
        className="grid grid-cols-1 md:grid-cols-12 gap-4 py-5 text-left"
        style={{
          borderTop: "1px solid var(--border-soft)",
        }}
      >
        <div className="md:col-span-7 space-y-1">
          <div className="flex items-center gap-2.5">
            <span className="text-sm font-semibold tracking-tight">
              {activeNode.name}
            </span>
            <span
              className="rounded-md px-2 py-0.5 text-xs font-medium"
              style={{
                backgroundColor:
                  activeNode.side === "in"
                    ? "var(--orb-icon-in-bg)"
                    : "var(--orb-icon-out-bg)",
                color:
                  activeNode.side === "in"
                    ? "var(--orb-cyan)"
                    : "var(--orb-lilac)",
              }}
            >
              {activeNode.badge}
            </span>
          </div>
          <p className="text-xs sm:text-sm leading-relaxed" style={{ color: "var(--muted)" }}>
            {activeNode.description}
          </p>
        </div>

        <div
          className="md:col-span-5 grid grid-cols-2 gap-3 md:pl-4 md:border-l"
          style={{ borderColor: "var(--border-soft)" }}
        >
          <div>
            <div className="text-xs" style={{ color: "var(--faint)" }}>
              {activeNode.metricLabel}
            </div>
            <div className="num mt-0.5 text-sm font-semibold">
              {activeNode.metricValue}
            </div>
          </div>
          <div>
            <div className="text-xs" style={{ color: "var(--faint)" }}>
              {activeNode.secondaryLabel}
            </div>
            <div className="num mt-0.5 text-sm font-semibold">
              {activeNode.secondaryValue}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
