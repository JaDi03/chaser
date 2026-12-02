import { cn } from "@/lib/cn";

interface ChaserMarkProps {
  className?: string;
  tone?: "theme" | "dark";
}

export function ChaserMark({
  className = "h-6 w-6",
  tone = "theme",
}: ChaserMarkProps) {
  const bot = tone === "dark" ? "#7f939a" : "var(--mark-bot)";
  const mid = tone === "dark" ? "#5eead4" : "var(--mark-mid)";
  const top = tone === "dark" ? "#e6fffa" : "var(--mark-top)";

  return (
    <svg
      viewBox="0 0 24 24"
      className={cn("shrink-0", className)}
      fill="none"
      aria-hidden="true"
    >
      <rect
        x="2"
        y="13.5"
        width="12"
        height="5.5"
        rx="1.5"
        fill={bot}
        fillOpacity="0.78"
      />
      <path
        d="M12 13.5V10.5"
        stroke={mid}
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <rect x="10" y="5" width="12" height="5.5" rx="1.5" fill={top} />
    </svg>
  );
}
