"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, CheckCircle2, ExternalLink, X } from "lucide-react";
import { decodeEventLog, type Address, type PublicClient } from "viem";
import { useConnection, useWriteContract } from "wagmi";
import {
  CHASER_FACTORY_ABI,
  CHASER_VAULT_ABI,
  ERC20_TEST_TOKEN_ABI,
} from "@/lib/abis";
import { formatChaserError } from "@/lib/errors";
import { waitForSuccess } from "@/lib/tx";
import {
  explorerAddressUrl,
  explorerTxUrl,
  formatEthFromWei,
  formatRangeHalfPercent,
  shortenAddress,
  type NetworkConfig,
} from "@/lib/networks";
import { shortenHash } from "@/lib/proof";
import {
  computeDepositQuote,
  formatPrice,
  formatTokenUnits,
  parseTokenAmount,
  tickToPrice,
} from "@/lib/v4-math";
import { WalletButton } from "@/components/app/wallet-button";
import type { ChaserLiveState } from "@/hooks/use-chaser-data";

interface DepositPanelProps {
  network: NetworkConfig;
  state: ChaserLiveState;
  destClient: PublicClient;
  onRefresh: () => Promise<void>;
  onVaultCreated: (vaultAddress: Address) => void;
  onJumpToPortfolio: () => void;
}

interface CreatedVaultSummary {
  vault: Address;
  txHash: `0x${string}`;
  tokenId: bigint | null;
  tickLower: number;
  tickUpper: number;
}

const TESTNET_FAUCET_AMOUNT = 500n;

export function DepositPanel({
  network,
  state,
  destClient,
  onRefresh,
  onVaultCreated,
  onJumpToPortfolio,
}: DepositPanelProps) {
  const connection = useConnection();
  const writeContractMutation = useWriteContract();
  const isConnected =
    connection.status === "connected" && Boolean(connection.address);
  const wrongChain = isConnected && connection.chainId !== network.chainId;

  const connectionKey = `${connection.address ?? "none"}-${connection.chainId ?? 0}`;
  const [rawAmount0, setRawAmount0] = useState("100");
  const [flowUi, setFlowUi] = useState<{
    key: string;
    busyStep: string | null;
    faucetStep: string | null;
    errorMsg: string | null;
    createdSummary: CreatedVaultSummary | null;
    showCreatedModal: boolean;
  }>({
    key: connectionKey,
    busyStep: null,
    faucetStep: null,
    errorMsg: null,
    createdSummary: null,
    showCreatedModal: false,
  });

  const busyStep = flowUi.key === connectionKey ? flowUi.busyStep : null;
  const faucetStep = flowUi.key === connectionKey ? flowUi.faucetStep : null;
  const errorMsg = flowUi.key === connectionKey ? flowUi.errorMsg : null;
  const createdSummary =
    flowUi.key === connectionKey ? flowUi.createdSummary : null;
  const showCreatedModal =
    flowUi.key === connectionKey ? flowUi.showCreatedModal : false;

  const setBusyStep = (value: string | null) =>
    setFlowUi((prev) => ({
      ...(prev.key === connectionKey
        ? prev
        : {
            busyStep: null,
            faucetStep: null,
            errorMsg: null,
            createdSummary: null,
            showCreatedModal: false,
          }),
      key: connectionKey,
      busyStep: value,
    }));
  const setFaucetStep = (value: string | null) =>
    setFlowUi((prev) => ({
      ...(prev.key === connectionKey
        ? prev
        : {
            busyStep: null,
            faucetStep: null,
            errorMsg: null,
            createdSummary: null,
            showCreatedModal: false,
          }),
      key: connectionKey,
      faucetStep: value,
    }));
  const setErrorMsg = (value: string | null) =>
    setFlowUi((prev) => ({
      ...(prev.key === connectionKey
        ? prev
        : {
            busyStep: null,
            faucetStep: null,
            errorMsg: null,
            createdSummary: null,
            showCreatedModal: false,
          }),
      key: connectionKey,
      errorMsg: value,
    }));
  const setCreatedResult = (
    summary: CreatedVaultSummary | null,
    showModal: boolean
  ) =>
    setFlowUi((prev) => ({
      ...(prev.key === connectionKey
        ? prev
        : {
            busyStep: null,
            faucetStep: null,
            errorMsg: null,
            createdSummary: null,
            showCreatedModal: false,
          }),
      key: connectionKey,
      createdSummary: summary,
      showCreatedModal: showModal,
    }));
  const closeCreatedModal = () =>
    setFlowUi((prev) => ({
      ...(prev.key === connectionKey
        ? prev
        : {
            busyStep: null,
            faucetStep: null,
            errorMsg: null,
            createdSummary: null,
            showCreatedModal: false,
          }),
      key: connectionKey,
      showCreatedModal: false,
    }));

  const createdDialogRef = useRef<HTMLDialogElement | null>(null);
  const flowTokenRef = useRef(0);

  // Cancel any in-flight async flow if wallet account or network changes
  useEffect(() => {
    flowTokenRef.current += 1;
    createdDialogRef.current?.close();
  }, [connectionKey]);

  useEffect(() => {
    const dialog = createdDialogRef.current;
    if (!dialog) return;
    if (showCreatedModal && createdSummary !== null) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [showCreatedModal, createdSummary]);

  useEffect(() => {
    const dialog = createdDialogRef.current;
    if (!dialog) return;
    const onCancel = () =>
      setFlowUi((prev) => ({ ...prev, showCreatedModal: false }));
    dialog.addEventListener("cancel", onCancel);
    return () => dialog.removeEventListener("cancel", onCancel);
  }, []);

  const sym0 = state.token0.symbol;
  const sym1 = state.token1.symbol;
  const dec0 = state.token0.decimals;
  const dec1 = state.token1.decimals;

  const parsed0 = useMemo(
    () => parseTokenAmount(rawAmount0, dec0),
    [dec0, rawAmount0]
  );

  const quote = useMemo(() => {
    if (state.sqrtPriceX96 === null || state.tick === null) return null;
    const amt0 = parsed0.ok ? parsed0.value : 0n;
    return computeDepositQuote({
      sqrtPriceX96: state.sqrtPriceX96,
      tick: state.tick,
      tickSpacing: state.tickSpacing,
      widthTicks: state.widthTicks,
      amount0: amt0,
    });
  }, [parsed0, state.sqrtPriceX96, state.tick, state.tickSpacing, state.widthTicks]);

  const amount0Wei = parsed0.ok ? parsed0.value : 0n;
  const amount1Wei = quote?.amount1 ?? 0n;
  const liquidityQuote = quote?.liquidity ?? 0n;

  const rangeHalfPct = formatRangeHalfPercent(state.widthTicks);
  const reserveLabel = formatEthFromWei(state.reserveWei.toString());
  const factoryUrl = explorerAddressUrl(network.explorer, network.chaser.factory);
  const reactiveLabel = network.testnet ? "Lasna" : "Reactive";

  const poolFull = state.activeVaultCount >= state.maxVaults;
  const belowMinLiquidity =
    parsed0.ok && quote !== null && liquidityQuote < state.minLiquidity;
  const insufficientToken0 =
    isConnected && !wrongChain && parsed0.ok && state.walletBal0 < amount0Wei;
  const insufficientToken1 =
    isConnected && !wrongChain && parsed0.ok && state.walletBal1 < amount1Wei;
  const insufficientEth =
    isConnected && !wrongChain && state.walletEth < state.reserveWei;

  const validationWarning = !parsed0.ok
    ? parsed0.error
    : poolFull
      ? `Pool has reached its ${state.maxVaults} active vault limit.`
      : belowMinLiquidity
        ? "Deposit is below the pool minimum liquidity requirement."
        : insufficientToken0
          ? `Insufficient ${sym0} balance.`
          : insufficientToken1
            ? `Insufficient ${sym1} balance.`
            : insufficientEth
              ? `Insufficient ETH for the ${reserveLabel} callback reserve.`
              : null;

  const handleFaucet = async () => {
    if (!network.testnet || !isConnected || !connection.address || wrongChain) {
      setErrorMsg(`Connect your wallet on ${network.name} to mint test tokens.`);
      return;
    }

    const token = flowTokenRef.current;
    const mint0 = TESTNET_FAUCET_AMOUNT * 10n ** BigInt(dec0);
    const mint1 = TESTNET_FAUCET_AMOUNT * 10n ** BigInt(dec1);

    setErrorMsg(null);
    setFaucetStep(`Minting ${TESTNET_FAUCET_AMOUNT.toString()} ${sym0} (1/2)...`);

    try {
      await destClient.simulateContract({
        address: state.token0.address,
        abi: ERC20_TEST_TOKEN_ABI,
        functionName: "mint",
        args: [connection.address, mint0],
        account: connection.address,
      });
      if (flowTokenRef.current !== token) return;

      const hash0 = await writeContractMutation.mutateAsync({
        address: state.token0.address,
        abi: ERC20_TEST_TOKEN_ABI,
        functionName: "mint",
        args: [connection.address, mint0],
        chainId: network.chainId,
      });
      await waitForSuccess(destClient, hash0);
      if (flowTokenRef.current !== token) return;

      setFaucetStep(`Minting ${TESTNET_FAUCET_AMOUNT.toString()} ${sym1} (2/2)...`);
      await destClient.simulateContract({
        address: state.token1.address,
        abi: ERC20_TEST_TOKEN_ABI,
        functionName: "mint",
        args: [connection.address, mint1],
        account: connection.address,
      });
      if (flowTokenRef.current !== token) return;

      const hash1 = await writeContractMutation.mutateAsync({
        address: state.token1.address,
        abi: ERC20_TEST_TOKEN_ABI,
        functionName: "mint",
        args: [connection.address, mint1],
        chainId: network.chainId,
      });
      await waitForSuccess(destClient, hash1);
      if (flowTokenRef.current !== token) return;

      await onRefresh();
    } catch (error) {
      if (flowTokenRef.current !== token) return;
      setErrorMsg(formatChaserError(error));
    } finally {
      if (flowTokenRef.current === token) {
        setFaucetStep(null);
      }
    }
  };

  const handleDeposit = async () => {
    if (
      !isConnected ||
      !connection.address ||
      wrongChain ||
      !network.chaser.factory ||
      !network.chaser.pool ||
      state.tick === null ||
      !parsed0.ok ||
      !quote ||
      validationWarning
    ) {
      return;
    }

    const token = flowTokenRef.current;
    const factoryAddr = network.chaser.factory as Address;
    const poolId = network.chaser.pool.poolId as `0x${string}`;
    const expectedTick = state.tick;

    setErrorMsg(null);
    setCreatedResult(null, false);

    try {
      // Step 1: exact approve token0 if needed
      if (state.factoryAllowance0 < amount0Wei) {
        setBusyStep(`Approving exact ${sym0}...`);
        await destClient.simulateContract({
          address: state.token0.address,
          abi: ERC20_TEST_TOKEN_ABI,
          functionName: "approve",
          args: [factoryAddr, amount0Wei],
          account: connection.address,
        });
        if (flowTokenRef.current !== token) return;

        const hash0 = await writeContractMutation.mutateAsync({
          address: state.token0.address,
          abi: ERC20_TEST_TOKEN_ABI,
          functionName: "approve",
          args: [factoryAddr, amount0Wei],
          chainId: network.chainId,
        });
        setBusyStep(`Confirming ${sym0} approval...`);
        await waitForSuccess(destClient, hash0);
        if (flowTokenRef.current !== token) return;
      }

      // Step 2: exact approve token1 if needed
      if (amount1Wei > 0n && state.factoryAllowance1 < amount1Wei) {
        setBusyStep(`Approving exact ${sym1}...`);
        await destClient.simulateContract({
          address: state.token1.address,
          abi: ERC20_TEST_TOKEN_ABI,
          functionName: "approve",
          args: [factoryAddr, amount1Wei],
          account: connection.address,
        });
        if (flowTokenRef.current !== token) return;

        const hash1 = await writeContractMutation.mutateAsync({
          address: state.token1.address,
          abi: ERC20_TEST_TOKEN_ABI,
          functionName: "approve",
          args: [factoryAddr, amount1Wei],
          chainId: network.chainId,
        });
        setBusyStep(`Confirming ${sym1} approval...`);
        await waitForSuccess(destClient, hash1);
        if (flowTokenRef.current !== token) return;
      }

      // Step 3: simulate and send ChaserFactory.create with exact reserveWei and slippage guard
      setBusyStep("Simulating vault creation...");
      await destClient.simulateContract({
        address: factoryAddr,
        abi: CHASER_FACTORY_ABI,
        functionName: "create",
        args: [
          poolId,
          amount0Wei,
          amount1Wei,
          expectedTick,
          state.maxSlippageTicks,
        ],
        value: state.reserveWei,
        account: connection.address,
      });
      if (flowTokenRef.current !== token) return;

      setBusyStep("Sending vault transaction...");
      const createHash = await writeContractMutation.mutateAsync({
        address: factoryAddr,
        abi: CHASER_FACTORY_ABI,
        functionName: "create",
        args: [
          poolId,
          amount0Wei,
          amount1Wei,
          expectedTick,
          state.maxSlippageTicks,
        ],
        value: state.reserveWei,
        chainId: network.chainId,
      });

      setBusyStep("Waiting for confirmation...");
      const receipt = await waitForSuccess(destClient, createHash);
      if (flowTokenRef.current !== token) return;

      let newVaultAddr: Address | null = null;
      let createdTickLower = 0;
      let createdTickUpper = 0;
      for (const log of receipt.logs) {
        if (log.address.toLowerCase() !== factoryAddr.toLowerCase()) continue;
        try {
          const decoded = decodeEventLog({
            abi: CHASER_FACTORY_ABI,
            data: log.data,
            topics: log.topics,
          });
          if (decoded.eventName === "VaultCreated") {
            newVaultAddr = decoded.args.vault as Address;
            createdTickLower = Number(decoded.args.tickLower);
            createdTickUpper = Number(decoded.args.tickUpper);
            break;
          }
        } catch {
          continue;
        }
      }

      if (newVaultAddr) {
        let tokenId: bigint | null = null;
        try {
          const rawTokenId = await destClient.readContract({
            address: newVaultAddr,
            abi: CHASER_VAULT_ABI,
            functionName: "tokenId",
          });
          tokenId = rawTokenId > 0n ? rawTokenId : null;
        } catch {
          tokenId = null;
        }
        if (flowTokenRef.current !== token) return;

        onVaultCreated(newVaultAddr);
        setCreatedResult(
          {
            vault: newVaultAddr,
            txHash: createHash,
            tokenId,
            tickLower: createdTickLower,
            tickUpper: createdTickUpper,
          },
          true
        );
      }
      await onRefresh();
    } catch (error) {
      if (flowTokenRef.current !== token) return;
      setErrorMsg(formatChaserError(error));
      await onRefresh();
    } finally {
      if (flowTokenRef.current === token) {
        setBusyStep(null);
      }
    }
  };

  const isBusy = busyStep !== null || faucetStep !== null;

  return (
    <aside
      className="flex flex-col lg:sticky lg:top-14 lg:border-l lg:border-b lg:rounded-bl-xl"
      style={{
        backgroundColor: "var(--surface)",
        borderColor: "var(--border-soft)",
      }}
    >
      {/* Sidebar Header */}
      <div
        className="px-4 lg:px-5 py-4 space-y-1"
        style={{ borderBottom: "1px solid var(--border-soft)" }}
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Create Position</h2>
          <span
            className="shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 font-mono text-xs font-medium"
            style={{
              backgroundColor: "var(--accent-soft)",
              color: "var(--accent)",
            }}
          >
            Reactive Autopilot
          </span>
        </div>
        <p className="text-xs leading-relaxed" style={{ color: "var(--muted)" }}>
          Deposit directly into Uniswap v4{" "}
          <strong style={{ color: "var(--ink)" }}>
            {sym0} / {sym1}
          </strong>{" "}
          through your non-custodial vault.
        </p>
      </div>

      {/* Testnet Faucet Strip (ONLY when testnet === true) */}
      {network.testnet && (
        <div
          className="flex items-center justify-between gap-2 px-4 lg:px-5 py-2.5 text-xs"
          style={{
            backgroundColor: "var(--bg)",
            borderBottom: "1px solid var(--border-soft)",
          }}
        >
          <span style={{ color: "var(--muted)" }}>
            {faucetStep ?? "Testnet tokens (free)"}
          </span>
          <button
            type="button"
            disabled={isBusy || !isConnected || wrongChain}
            onClick={() => void handleFaucet()}
            className="chaser-link font-medium cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Get {sym0} &amp; {sym1}
          </button>
        </div>
      )}

      {/* Flat Deposit Amount Section */}
      <div
        className="px-4 lg:px-5 py-4 space-y-3"
        style={{ borderBottom: "1px solid var(--border-soft)" }}
      >
        <div
          className="text-xs font-mono uppercase tracking-[0.08em]"
          style={{ color: "var(--faint)" }}
        >
          Deposit Amount
        </div>

        <div
          className="pb-3 space-y-1 transition-shadow duration-150 focus-within:shadow-[0_2px_0_0_var(--accent)]"
          style={{ borderBottom: "1px solid var(--border-soft)" }}
        >
          <div className="flex items-center justify-between gap-2">
            <input
              id="deposit-amount0"
              name="amount0"
              type="text"
              value={rawAmount0}
              onChange={(e) => {
                setRawAmount0(e.target.value);
                setErrorMsg(null);
              }}
              inputMode="decimal"
              autoComplete="off"
              spellCheck={false}
              aria-label={`${sym0} deposit amount`}
              disabled={isBusy}
              className="num w-full bg-transparent text-2xl font-medium outline-none"
              style={{ color: "var(--ink)" }}
            />
            <span className="shrink-0 font-mono text-xs font-semibold">
              {sym0}
            </span>
          </div>
          <div
            className="flex items-center justify-between text-xs"
            style={{ color: "var(--muted)" }}
          >
            <label htmlFor="deposit-amount0">Enter amount</label>
            <span className="num font-mono">
              Balance:{" "}
              {isConnected
                ? formatTokenUnits(state.walletBal0, dec0, 2)
                : "--"}
            </span>
          </div>
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <div className="num w-full text-2xl font-medium truncate">
              {quote ? formatTokenUnits(amount1Wei, dec1, 2) : "--"}
            </div>
            <span className="shrink-0 font-mono text-xs font-semibold">
              {sym1}
            </span>
          </div>
          <div
            className="flex items-center justify-between text-xs"
            style={{ color: "var(--muted)" }}
          >
            <span>Auto-matched to live price</span>
            <span className="num font-mono">
              Balance:{" "}
              {isConnected
                ? formatTokenUnits(state.walletBal1, dec1, 2)
                : "--"}
            </span>
          </div>
        </div>
      </div>

      {/* Flat Strategy Summary Section */}
      <div
        className="px-4 lg:px-5 py-4 space-y-2 text-xs"
        style={{ borderBottom: "1px solid var(--border-soft)" }}
      >
        <div className="flex items-center justify-between">
          <span
            className="font-mono text-xs uppercase tracking-[0.08em]"
            style={{ color: "var(--faint)" }}
          >
            Fixed {rangeHalfPct} Strategy
          </span>
          <span style={{ color: "var(--muted)" }}>Built-in · 0 swaps</span>
        </div>

        <div
          className="flex items-center justify-between gap-2"
          style={{ color: "var(--muted)" }}
        >
          <span>Opening range</span>
          <span className="num font-mono font-medium" style={{ color: "var(--ink)" }}>
            {quote
              ? `${formatPrice(tickToPrice(quote.tickLower, dec0, dec1))} to ${formatPrice(tickToPrice(quote.tickUpper, dec0, dec1))}`
              : "..."}
          </span>
        </div>

        <div
          className="flex items-center justify-between gap-2"
          style={{ color: "var(--muted)" }}
        >
          <span>Reactive trigger</span>
          <span className="num font-mono font-medium" style={{ color: "var(--ink)" }}>
            {quote
              ? `< ${formatPrice(tickToPrice(quote.tickLower - state.widthTicks, dec0, dec1))} or > ${formatPrice(tickToPrice(quote.tickUpper + state.widthTicks, dec0, dec1))}`
              : "..."}
          </span>
        </div>

        <div
          className="flex items-center justify-between gap-2"
          style={{ color: "var(--muted)" }}
        >
          <span>Callback gas reserve</span>
          <span className="num font-mono" style={{ color: "var(--ink)" }}>
            {reactiveLabel} · {reserveLabel}
          </span>
        </div>

        <div
          className="flex items-center justify-between gap-2 pt-2 text-xs"
          style={{
            borderTop: "1px solid var(--border-soft)",
            color: "var(--faint)",
          }}
        >
          <span>Non-refundable reserve</span>
          {factoryUrl && network.chaser.factory ? (
            <a
              href={factoryUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="chaser-link inline-flex shrink-0 whitespace-nowrap items-center gap-1 font-mono"
            >
              <span>Factory {shortenAddress(network.chaser.factory)}</span>
              <ExternalLink className="h-2.5 w-2.5 shrink-0" />
            </a>
          ) : null}
        </div>
      </div>

      {/* Action Footer */}
      <div className="px-4 lg:px-5 py-4 space-y-3">
        {(errorMsg || validationWarning) && (
          <div
            role="alert"
            className="rounded-md px-3 py-2 text-xs leading-relaxed"
            style={{
              backgroundColor: errorMsg ? "var(--neg-soft)" : "var(--warn-soft)",
              color: errorMsg ? "var(--neg)" : "var(--warn)",
            }}
          >
            {errorMsg ?? validationWarning}
          </div>
        )}

        {!isConnected || wrongChain ? (
          <WalletButton
            network={network}
            labelWhenDisconnected="Connect wallet to deposit"
            className="chaser-cta flex w-full items-center justify-center gap-2 rounded-md py-2.5 text-sm font-semibold cursor-pointer"
          />
        ) : (
          <button
            type="button"
            disabled={isBusy || Boolean(validationWarning) || state.tick === null}
            onClick={() => void handleDeposit()}
            className="chaser-cta w-full rounded-md py-2.5 text-sm font-semibold cursor-pointer"
          >
            {busyStep ?? "Deposit & activate Chaser"}
          </button>
        )}

        {createdSummary && (
          <div
            className="flex items-center justify-between gap-2 rounded-md px-3 py-2 text-xs"
            style={{
              backgroundColor: "var(--ok-soft)",
              color: "var(--ok)",
            }}
          >
            <span className="font-medium truncate">
              Vault {shortenAddress(createdSummary.vault)} opened on Uniswap v4
            </span>
            <button
              type="button"
              onClick={() => {
                setCreatedResult(null, false);
                onJumpToPortfolio();
              }}
              className="inline-flex items-center gap-1 underline font-semibold shrink-0 cursor-pointer"
            >
              <span>View in Portfolio</span>
              <ArrowRight className="h-3 w-3" />
            </button>
          </div>
        )}
      </div>

      {/* Native <dialog> Confirmation After Vault Creation */}
      <dialog
        ref={createdDialogRef}
        onClick={(event) => {
          if (event.target === createdDialogRef.current) {
            closeCreatedModal();
          }
        }}
        className="m-auto w-[min(92vw,440px)] rounded-2xl bg-transparent p-0 text-left"
        aria-labelledby="created-dialog-title"
      >
        {createdSummary && (
          <div
            className="chaser-surface rounded-2xl p-5 space-y-4"
            style={{ color: "var(--ink)" }}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <CheckCircle2
                  className="mt-0.5 h-5 w-5 shrink-0"
                  style={{ color: "var(--ok)" }}
                />
                <div>
                  <h3
                    id="created-dialog-title"
                    className="text-base font-semibold"
                  >
                    Position created
                  </h3>
                  <p className="mt-0.5 text-xs" style={{ color: "var(--muted)" }}>
                    Your Chaser vault is active on Uniswap v4 and registered with Reactive Autopilot.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeCreatedModal}
                className="chaser-btn flex h-8 w-8 shrink-0 items-center justify-center rounded-lg cursor-pointer"
                aria-label="Close confirmation dialog"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="chaser-elev rounded-xl p-3 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span style={{ color: "var(--muted)" }}>Vault</span>
                {explorerAddressUrl(network.explorer, createdSummary.vault) ? (
                  <a
                    href={
                      explorerAddressUrl(
                        network.explorer,
                        createdSummary.vault
                      ) ?? undefined
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    className="chaser-link inline-flex items-center gap-1 font-mono"
                  >
                    <span>{shortenAddress(createdSummary.vault)}</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                ) : (
                  <span className="font-mono">
                    {shortenAddress(createdSummary.vault)}
                  </span>
                )}
              </div>

              <div className="flex items-center justify-between gap-2">
                <span style={{ color: "var(--muted)" }}>Uniswap v4 NFT</span>
                <span className="num font-mono font-medium">
                  {createdSummary.tokenId !== null
                    ? `#${createdSummary.tokenId.toString()}`
                    : "Minted on PositionManager"}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span style={{ color: "var(--muted)" }}>Active range</span>
                <span className="num font-mono">
                  {formatPrice(
                    tickToPrice(createdSummary.tickLower, dec0, dec1)
                  )}{" "}
                  to{" "}
                  {formatPrice(
                    tickToPrice(createdSummary.tickUpper, dec0, dec1)
                  )}{" "}
                  {sym1}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span style={{ color: "var(--muted)" }}>Transaction</span>
                {explorerTxUrl(network.explorer, createdSummary.txHash) ? (
                  <a
                    href={
                      explorerTxUrl(network.explorer, createdSummary.txHash) ??
                      undefined
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    className="chaser-link inline-flex items-center gap-1 font-mono"
                  >
                    <span>{shortenHash(createdSummary.txHash)}</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                ) : (
                  <span className="font-mono">
                    {shortenHash(createdSummary.txHash)}
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={closeCreatedModal}
                className="chaser-btn rounded-xl px-4 py-2 text-xs font-medium cursor-pointer"
              >
                Stay on Pool
              </button>
              <button
                type="button"
                onClick={() => {
                  closeCreatedModal();
                  onJumpToPortfolio();
                }}
                className="chaser-cta inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                <span>View in Portfolio</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </dialog>
    </aside>
  );
}
