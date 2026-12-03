"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { ExternalLink, X } from "lucide-react";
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
  contracts,
  className,
  children = "Launch App",
}: LaunchAppButtonProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const onCancel = () => dialog.close();
    dialog.addEventListener("cancel", onCancel);
    return () => dialog.removeEventListener("cancel", onCancel);
  }, []);

  if (appUrl) {
    return (
      <a
        href={appUrl}
        className={cn(
          "chaser-cta inline-flex items-center justify-center gap-2 font-medium",
          className
        )}
      >
        {children}
      </a>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => dialogRef.current?.showModal()}
        className={cn(
          "chaser-cta inline-flex items-center justify-center gap-2 font-medium cursor-pointer",
          className
        )}
      >
        {children}
      </button>

      <dialog
        ref={dialogRef}
        onClick={(event) => {
          if (event.target === dialogRef.current) {
            dialogRef.current.close();
          }
        }}
        className="m-auto w-[min(92vw,460px)] rounded-2xl p-0 bg-transparent text-left"
        aria-labelledby="launch-dialog-title"
      >
        <div
          className="chaser-surface rounded-2xl p-5 sm:p-6 space-y-4"
          style={{ color: "var(--ink)" }}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <h2 id="launch-dialog-title" className="text-base font-semibold">
                Chaser App on Unichain Sepolia
              </h2>
              <p className="text-xs leading-relaxed" style={{ color: "var(--muted)" }}>
                The trading app deploys next on its dedicated subdomain. While the subdomain is being connected, you can inspect the live testnet contracts directly on-chain.
              </p>
            </div>
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              className="chaser-btn flex h-8 w-8 shrink-0 items-center justify-center rounded-lg cursor-pointer"
              aria-label="Close dialog"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="space-y-2 text-xs">
            {contracts.map((item) => (
              <div
                key={item.label}
                className="chaser-elev flex items-center justify-between gap-3 rounded-xl px-3 py-2.5"
              >
                <div>
                  <div className="font-medium">{item.label}</div>
                  <div style={{ color: "var(--muted)" }}>{item.network}</div>
                </div>
                {item.url ? (
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="chaser-link font-mono inline-flex items-center gap-1 shrink-0"
                  >
                    <span>{item.shortAddress}</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                ) : (
                  <span className="font-mono" style={{ color: "var(--muted)" }}>
                    {item.shortAddress}
                  </span>
                )}
              </div>
            ))}
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              className="chaser-btn rounded-xl px-4 py-2 text-xs font-medium cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
