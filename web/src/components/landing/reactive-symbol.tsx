"use client";

import { useId } from "react";
import { useTheme } from "@/components/theme-provider";

interface ReactiveSymbolProps {
  size?: number;
  className?: string;
}

/**
 * Official Reactive Network standalone symbol from https://reactive.network/press
 * - Dark mode: symbol-color-white.svg
 * - Light mode: symbol-color-black.svg
 */
export function ReactiveSymbol({ size = 88, className }: ReactiveSymbolProps) {
  const { theme } = useTheme();
  const gradId = useId();
  const isLight = theme === "light";

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      role="img"
      aria-label="Reactive Network logo"
    >
      {isLight ? (
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M32 16C32 24.8366 24.8366 32 16 32C7.16344 32 0 24.8366 0 16C0 7.16344 7.16344 0 16 0C24.8366 0 32 7.16344 32 16ZM28 16C28 22.6274 22.6274 28 16 28C9.37258 28 4 22.6274 4 16C4 9.37258 9.37258 4 16 4C22.6274 4 28 9.37258 28 16ZM17 7L7 17H15V25L25 15H17V7Z"
          fill={`url(#${gradId})`}
        />
      ) : (
        <>
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M16 32C24.8366 32 32 24.8366 32 16C32 7.16344 24.8366 0 16 0C7.16344 0 0 7.16344 0 16C0 24.8366 7.16344 32 16 32ZM16 28C22.6274 28 28 22.6274 28 16C28 9.37258 22.6274 4 16 4C9.37258 4 4 9.37258 4 16C4 22.6274 9.37258 28 16 28Z"
            fill={`url(#${gradId})`}
          />
          <path d="M7 17L17 7V15H25L15 25V17H7Z" fill="white" />
        </>
      )}
      <defs>
        <linearGradient
          id={gradId}
          x1="0"
          y1="0"
          x2="32"
          y2="32"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#62D0FF" />
          <stop offset="0.5" stopColor="#3C2EFF" />
          <stop offset="1" stopColor="#CBB5FF" />
        </linearGradient>
      </defs>
    </svg>
  );
}
