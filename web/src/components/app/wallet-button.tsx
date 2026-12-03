"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ExternalLink,
  LogOut,
  Wallet,
  X,
} from "lucide-react";
import {
  useConnect,
  useConnection,
  useConnectors,
  useDisconnect,
  useSwitchChain,
  type Connector,
} from "wagmi";
import { formatChaserError } from "@/lib/errors";
import {
  explorerAddressUrl,
  shortenAddress,
  type NetworkConfig,
} from "@/lib/networks";

interface WalletButtonProps {
  network: NetworkConfig;
  labelWhenDisconnected?: string;
  className?: string;
}

export function WalletButton({
  network,
  labelWhenDisconnected = "Connect wallet",
  className,
}: WalletButtonProps) {
  const connection = useConnection();
  const connectors = useConnectors();
  const connectMutation = useConnect();
  const disconnectMutation = useDisconnect();
  const switchChainMutation = useSwitchChain();

  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [connectingUid, setConnectingUid] = useState<string | null>(null);

  const isConnected = connection.status === "connected" && Boolean(connection.address);
  const wrongChain = isConnected && connection.chainId !== network.chainId;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const onCancel = () => {
      setErrorMsg(null);
      setConnectingUid(null);
      dialog.close();
    };
    dialog.addEventListener("cancel", onCancel);
    return () => dialog.removeEventListener("cancel", onCancel);
  }, []);

  const openDialog = () => {
    setErrorMsg(null);
    dialogRef.current?.showModal();
  };

  const closeDialog = () => {
    setErrorMsg(null);
    setConnectingUid(null);
    dialogRef.current?.close();
  };

  const handleConnect = async (connector: Connector) => {
    setErrorMsg(null);
    setConnectingUid(connector.uid);
    try {
      await connectMutation.mutateAsync({
        connector,
        chainId: network.chainId,
      });
      closeDialog();
    } catch (error) {
      setErrorMsg(formatChaserError(error));
    } finally {
      setConnectingUid(null);
    }
  };

  const handleSwitchChain = async () => {
    setErrorMsg(null);
    try {
      await switchChainMutation.mutateAsync({ chainId: network.chainId });
    } catch (error) {
      setErrorMsg(formatChaserError(error));
      dialogRef.current?.showModal();
    }
  };

  const handleDisconnect = async () => {
    setErrorMsg(null);
    try {
      await disconnectMutation.mutateAsync({});
    } finally {
      closeDialog();
    }
  };

  const explorerLink = connection.address
    ? explorerAddressUrl(network.explorer, connection.address)
    : null;

  return (
    <>
      {wrongChain ? (
        <button
          type="button"
          onClick={handleSwitchChain}
          disabled={switchChainMutation.isPending}
          className={
            className ??
            "inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer transition-opacity"
          }
          style={{
            backgroundColor: "var(--warn-soft)",
            color: "var(--warn)",
            border: "1px solid var(--warn)",
          }}
        >
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>
            {switchChainMutation.isPending
              ? "Switching..."
              : `Switch to ${network.name}`}
          </span>
        </button>
      ) : isConnected && connection.address ? (
        <button
          type="button"
          onClick={openDialog}
          className={
            className ??
            "chaser-cta inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer"
          }
        >
          <span
            className="h-1.5 w-1.5 rounded-full"
            style={{ backgroundColor: "var(--cta-ink)" }}
          />
          <span className="num">{shortenAddress(connection.address)}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={openDialog}
          className={
            className ??
            "chaser-cta inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer"
          }
        >
          <Wallet className="h-3.5 w-3.5 shrink-0" />
          <span>{labelWhenDisconnected}</span>
        </button>
      )}

      <dialog
        ref={dialogRef}
        onClick={(event) => {
          if (event.target === dialogRef.current) closeDialog();
        }}
        className="m-auto w-[min(92vw,420px)] rounded-2xl bg-transparent p-0 text-left"
        aria-labelledby="wallet-dialog-title"
      >
        <div
          className="chaser-surface rounded-2xl p-5 space-y-4"
          style={{ color: "var(--ink)" }}
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 id="wallet-dialog-title" className="text-base font-semibold">
                {isConnected ? "Connected wallet" : "Connect wallet"}
              </h2>
              <p className="mt-0.5 text-xs" style={{ color: "var(--muted)" }}>
                {isConnected
                  ? `Target network: ${network.name} (${network.chainId})`
                  : `Supported network: ${network.name} (${network.chainId})`}
              </p>
            </div>
            <button
              type="button"
              onClick={closeDialog}
              className="chaser-btn flex h-8 w-8 items-center justify-center rounded-lg cursor-pointer"
              aria-label="Close wallet dialog"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl px-3 py-2.5 text-xs leading-relaxed"
              style={{
                backgroundColor: "var(--neg-soft)",
                color: "var(--neg)",
              }}
            >
              {errorMsg}
            </div>
          )}

          {isConnected && connection.address ? (
            <div className="space-y-3">
              <div className="chaser-elev rounded-xl p-3 space-y-1.5 text-xs">
                <div style={{ color: "var(--muted)" }}>Address</div>
                <div className="font-mono break-all">{connection.address}</div>
                <div className="flex items-center justify-between pt-1">
                  <span style={{ color: "var(--muted)" }}>
                    Chain ID: <span className="num">{connection.chainId ?? "?"}</span>
                  </span>
                  {explorerLink && (
                    <a
                      href={explorerLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="chaser-link inline-flex items-center gap-1 font-mono"
                    >
                      <span>Explorer</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </div>

              {wrongChain && (
                <button
                  type="button"
                  onClick={handleSwitchChain}
                  disabled={switchChainMutation.isPending}
                  className="chaser-cta w-full rounded-xl py-2.5 text-xs font-semibold cursor-pointer"
                >
                  {switchChainMutation.isPending
                    ? "Switching network..."
                    : `Switch to ${network.name}`}
                </button>
              )}

              <button
                type="button"
                onClick={handleDisconnect}
                disabled={disconnectMutation.isPending}
                className="chaser-btn inline-flex w-full items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-medium cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Disconnect</span>
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              {[...connectors]
                .sort((a, b) =>
                  a.id === "injected" ? 1 : b.id === "injected" ? -1 : 0
                )
                .map((connector) => (
                  <button
                    key={connector.uid}
                    type="button"
                    onClick={() => handleConnect(connector)}
                    disabled={connectMutation.isPending}
                    className="chaser-elev hover:border-[var(--border-strong)] flex w-full items-center justify-between rounded-xl px-3.5 py-3 text-left text-xs transition-colors cursor-pointer"
                  >
                    <span className="font-medium">
                      {connector.name === "Injected"
                        ? "Browser Wallet (Injected)"
                        : connector.name}
                    </span>
                    <span className="font-mono" style={{ color: "var(--muted)" }}>
                      {connectingUid === connector.uid ? "Connecting..." : "Connect"}
                    </span>
                  </button>
                ))}
              <p className="pt-1 text-xs leading-relaxed" style={{ color: "var(--faint)" }}>
                Chaser only requests exact token approvals and never asks for unlimited spending caps.
              </p>
            </div>
          )}
        </div>
      </dialog>
    </>
  );
}
