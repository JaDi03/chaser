
"use client";

import { useState } from "react";
import { Menu, Moon, Sun, X } from "lucide-react";
import { useTheme } from "@/components/theme-provider";
import { ChaserMark } from "@/components/landing/chaser-mark";
import {
  LaunchAppButton,
  type DeployedLink,
} from "@/components/landing/launch-app-action";

const NAV_ITEMS = [
  { label: "Why Reactive", href: "#why-reactive" },
  { label: "Flow", href: "#flow" },
  { label: "How it moves", href: "#how-it-moves" },
  { label: "Comparison", href: "#comparison" },
  { label: "Safety", href: "#safety" },
];

interface LandingHeaderProps {
  appUrl: string | null;
  contracts: DeployedLink[];
}

export function LandingHeader({
  appUrl,
  contracts,
}: LandingHeaderProps) {
  const { theme, toggleTheme } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header
      className="sticky top-0 z-40 w-full backdrop-blur-md transition-colors"
      style={{
        backgroundColor: "var(--header-bg)",
        borderBottom: "1px solid var(--border-soft)",
      }}
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="flex h-16 items-center justify-between gap-3">
          {/* Brand */}
          <a href="#top" className="flex items-center gap-2 shrink-0">
            <ChaserMark className="h-8 w-8" />
            <span className="text-[22px] sm:text-2xl font-medium tracking-[-0.025em] leading-none">
              Chaser
            </span>
          </a>

          {/* Desktop Navigation */}
          <nav
            className="hidden lg:flex items-center gap-1"
            aria-label="Primary sections"
          >
            {NAV_ITEMS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="rounded-md px-3 py-1.5 font-mono text-xs tracking-[-0.02em] transition-colors hover:bg-[var(--elev)] hover:text-[var(--ink)]"
                style={{ color: "var(--muted)" }}
              >
                {item.label}
              </a>
            ))}
          </nav>

          {/* Actions */}
          <div className="flex items-center gap-2">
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
                  <span className="hidden sm:inline">Light</span>
                </>
              ) : (
                <>
                  <Moon className="h-3.5 w-3.5" style={{ color: "var(--muted)" }} />
                  <span className="hidden sm:inline">Dark</span>
                </>
              )}
            </button>

            <LaunchAppButton
              appUrl={appUrl}
              contracts={contracts}
              className="h-8 rounded-md px-3.5 text-xs"
            >
              Launch App
            </LaunchAppButton>

            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              className="chaser-btn lg:hidden flex h-8 w-8 items-center justify-center rounded-md cursor-pointer"
              aria-label="Toggle navigation menu"
              aria-expanded={menuOpen}
            >
              {menuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {menuOpen && (
          <div
            className="lg:hidden py-2.5"
            style={{ borderTop: "1px solid var(--border-soft)" }}
          >
            <nav className="flex flex-col gap-0.5" aria-label="Mobile navigation">
              {NAV_ITEMS.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  onClick={() => setMenuOpen(false)}
                  className="rounded-lg px-2.5 py-2 text-sm font-medium transition-colors hover:bg-[var(--elev)]"
                  style={{ color: "var(--ink)" }}
                >
                  {item.label}
                </a>
              ))}
            </nav>
          </div>
        )}
      </div>
    </header>
  );
}
