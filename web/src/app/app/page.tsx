import { ChaserApp } from "@/components/app/chaser-app";
import { getActiveNetworks } from "@/lib/networks";

export default function AppPage() {
  const activeNetworks = getActiveNetworks();
  const primaryNetwork = activeNetworks[0];

  if (!primaryNetwork) {
    return (
      <main className="mx-auto flex min-h-screen max-w-xl items-center justify-center px-6">
        <div className="chaser-surface rounded-2xl p-6 space-y-2 text-center">
          <h1 className="text-lg font-semibold">No active network configured</h1>
          <p className="text-xs leading-relaxed" style={{ color: "var(--muted)" }}>
            Add a deployed factory and pool configuration in{" "}
            <span className="font-mono">config/networks/*.json</span> and rebuild.
          </p>
        </div>
      </main>
    );
  }

  return <ChaserApp network={primaryNetwork} />;
}
