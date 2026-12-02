"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

interface CopyAddressButtonProps {
  address: string;
  label: string;
}

export function CopyAddressButton({ address, label }: CopyAddressButtonProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be blocked in non-secure contexts
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      className="chaser-btn inline-flex h-7 w-7 items-center justify-center rounded-lg cursor-pointer shrink-0"
      aria-label={copied ? `${label} address copied` : `Copy ${label} address`}
      title={copied ? "Copied" : "Copy full address"}
    >
      {copied ? (
        <Check className="h-3.5 w-3.5" style={{ color: "var(--ok)" }} />
      ) : (
        <Copy className="h-3.5 w-3.5" style={{ color: "var(--muted)" }} />
      )}
    </button>
  );
}
