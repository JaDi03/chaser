"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "@/components/theme-provider";
import { ChaserMark } from "@/components/landing/chaser-mark";
import { WalletButton } from "@/components/app/wallet-button";
import type { NetworkConfig } from "@/lib/networks";

export type AppTab = "pool" | "portfolio" | "proof";

interface AppHeaderProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  portfolioCount: number;
  network: NetworkConfig;
}

export function AppHeader({
  activeTab,
  onSelectTab,
  portfolioCount,
  network,
}: AppHeaderProps) {
  const { theme, toggleTheme } = useTheme();
  const reactiveLabel = network.testnet ? "Reactive Lasna" : "Reactive Mainnet";

  return (
    <header
      className="sticky top-0 z-30 w-full backdrop-blur-md"
      style={{
        backgroundColor: "var(--header-bg)",
        borderBottom: "1px solid var(--border-soft)",
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 lg:px-5 min-h-14 py-2 sm:py-0">
        {/* Left: Brand + Inline Flat Terminal Tabs */}
        <div className="flex items-center gap-5 min-w-0">
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- Full document navigation restores / strict connect-src 'self' CSP */}
          <a
            href="/"
            className="flex items-center gap-2 shrink-0"
            aria-label="Chaser home"
          >
            <ChaserMark className="h-7 w-7" />
            <span className="font-medium text-lg tracking-[-0.025em] leading-none">
              Chaser
            </span>
          </a>

          <nav
            className="hidden sm:flex items-center gap-1"
            role="tablist"
            aria-label="Main sections"
          >
            {(
              [
                { id: "pool", label: "Pool" },
                { id: "portfolio", label: "Portfolio" },
                { id: "proof", label: "Proof" },
              ] as const
            ).map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => onSelectTab(tab.id)}
                  className="relative inline-flex h-14 items-center gap-1.5 px-3 text-xs font-medium transition-colors cursor-pointer"
                  style={{
                    color: selected ? "var(--ink)" : "var(--muted)",
                  }}
                >
                  {tab.id === "proof" && (
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: "var(--ok)" }}
                    />
                  )}
                  <span>{tab.label}</span>
                  {tab.id === "portfolio" && (
                    <span
                      className="num rounded-full px-1.5 py-0 font-mono text-[11px] font-semibold"
                      style={{
                        backgroundColor: "var(--accent-soft)",
                        color: "var(--accent)",
                      }}
                    >
                      {portfolioCount}
                    </span>
                  )}
                  {selected && (
                    <span
                      className="absolute inset-x-2 bottom-0 h-[2px]"
                      style={{ backgroundColor: "var(--accent)" }}
                    />
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Right: Network + Theme + Wallet */}
        <div className="flex items-center gap-2">
          <span
            className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 font-mono text-[11px]"
            style={{ color: "var(--muted)" }}
          >
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: "var(--ok)" }}
            />
            <span>
              {network.name} &lt;-&gt; {reactiveLabel}
            </span>
          </span>

          <button
            type="button"
            onClick={toggleTheme}
            className="chaser-btn inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium cursor-pointer"
            aria-label={
              theme === "dark" ? "Switch to light mode" : "Switch to dark mode"
            }
          >
            {theme === "dark" ? (
              <>
                <Sun className="h-3.5 w-3.5" style={{ color: "var(--muted)" }} />
                <span className="hidden md:inline">Light</span>
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5" style={{ color: "var(--muted)" }} />
                <span className="hidden md:inline">Dark</span>
              </>
            )}
          </button>

          <WalletButton
            network={network}
            className="chaser-cta inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-semibold cursor-pointer"
          />
        </div>
      </div>

      {/* Mobile flat underline tab bar (390 px) */}
      <nav
        className="flex sm:hidden items-center px-2"
        style={{ borderTop: "1px solid var(--border-soft)" }}
        role="tablist"
        aria-label="Mobile sections"
      >
        {(
          [
            { id: "pool", label: "Pool" },
            { id: "portfolio", label: "Portfolio" },
            { id: "proof", label: "Proof" },
          ] as const
        ).map((tab) => {
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => onSelectTab(tab.id)}
              className="relative flex-1 inline-flex h-10 items-center justify-center gap-1.5 text-xs font-medium cursor-pointer"
              style={{ color: selected ? "var(--ink)" : "var(--muted)" }}
            >
              {tab.id === "proof" && (
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: "var(--ok)" }}
                />
              )}
              <span>{tab.label}</span>
              {tab.id === "portfolio" && (
                <span
                  className="num rounded-full px-1.5 font-mono text-[11px] font-semibold"
                  style={{
                    backgroundColor: "var(--accent-soft)",
                    color: "var(--accent)",
                  }}
                >
                  {portfolioCount}
                </span>
              )}
              {selected && (
                <span
                  className="absolute inset-x-3 bottom-0 h-[2px]"
                  style={{ backgroundColor: "var(--accent)" }}
                />
              )}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
