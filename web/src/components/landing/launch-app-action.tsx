"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface DeployedLink {
  label: string;
  network: string;
  address: string;
  shortAddress: string;
  url: string | null;
}

interface LaunchAppButtonProps {
  appUrl: string | null;
  contracts: DeployedLink[];
  className?: string;
  children?: ReactNode;
}

export function LaunchAppButton({
  appUrl,
  className,
  children = "Launch App",
}: LaunchAppButtonProps) {
  const sharedClass = cn(
    "chaser-cta inline-flex items-center justify-center gap-2 font-medium",
    className
  );

  if (appUrl) {
    return (
      <a href={appUrl} className={sharedClass}>
        {children}
      </a>
    );
  }

  // Full document navigation applies /app route-scoped CSP connect-src while keeping / locked to 'self'.
  return (
    <a href="/app" className={sharedClass}>
      {children}
    </a>
  );
}
