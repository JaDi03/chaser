const CONTRACT_ERROR_MESSAGES: Record<string, string> = {
  PriceMoved:
    "Pool price moved past the slippage tolerance while preparing your deposit. Refresh and try again.",
  PoolFull:
    "This pool has reached its active vault cap. Wait for a slot to open or inspect existing vaults.",
  DepositTooSmall:
    "Deposit amount is below the pool minimum liquidity requirement.",
  WrongReserve:
    "Callback ETH reserve did not match the pool configuration. Refresh the page and retry.",
  PauseTooSoon:
    "Pause state can only be changed once every 10 minutes to limit shared Reactive callback costs.",
  NotOwner:
    "Only the vault owner wallet can perform this action.",
  AlreadyOpened:
    "This vault position is already open.",
  InvalidParams:
    "Transaction parameters were rejected by the contract. Refresh and verify your inputs.",
  PoolNotAllowed:
    "This pool is not registered in the ChaserFactory contract.",
  NothingToMove:
    "Position liquidity is too small to reposition at this tick.",
};

function extractErrorText(error: unknown): string {
  if (!error) return "";
  if (typeof error === "string") return error;
  if (error instanceof Error) {
    const parts: string[] = [error.name, error.message];
    const withExtra = error as Error & {
      shortMessage?: string;
      details?: string;
      data?: { errorName?: string };
      cause?: unknown;
    };
    if (typeof withExtra.shortMessage === "string") parts.push(withExtra.shortMessage);
    if (typeof withExtra.details === "string") parts.push(withExtra.details);
    if (typeof withExtra.data?.errorName === "string") parts.push(withExtra.data.errorName);
    if (withExtra.cause) parts.push(extractErrorText(withExtra.cause));
    return parts.join(" ");
  }
  return "";
}

export function formatChaserError(error: unknown): string {
  const combined = extractErrorText(error);

  if (combined.includes("TransactionRevertedError")) {
    return "The transaction reverted on-chain, so nothing changed except the gas fee. Refresh and try again.";
  }

  for (const [errorName, friendly] of Object.entries(CONTRACT_ERROR_MESSAGES)) {
    if (combined.includes(errorName)) {
      return friendly;
    }
  }

  const lower = combined.toLowerCase();

  if (
    lower.includes("user rejected") ||
    lower.includes("user denied") ||
    lower.includes("rejected the request") ||
    lower.includes("action_rejected")
  ) {
    return "Signature request was cancelled in your wallet.";
  }

  if (combined.includes("ProviderNotFoundError") || lower.includes("provider not found")) {
    return "No browser wallet found. Open Chaser in a browser with MetaMask or another wallet extension enabled.";
  }

  if (
    lower.includes("insufficient funds") ||
    lower.includes("exceeds the balance")
  ) {
    return "Insufficient ETH balance to cover the callback reserve and gas fees.";
  }

  if (
    lower.includes("transfer_from_failed") ||
    lower.includes("insufficient allowance")
  ) {
    return "Token balance or allowance was too low. Check your token balance and retry.";
  }

  if (
    lower.includes("chain mismatch") ||
    lower.includes("wrong network") ||
    lower.includes("does not match the target chain")
  ) {
    return "Your wallet is on a different network. Switch to the supported Chaser network first.";
  }

  if (
    lower.includes("429") ||
    lower.includes("rate limit") ||
    lower.includes("too many requests") ||
    lower.includes("timeout") ||
    lower.includes("failed to fetch")
  ) {
    return "Public RPC is busy or temporarily unreachable. Your funds stay safe on-chain; retry shortly or use the block explorer.";
  }

  return "Transaction could not be completed. Refresh live pool data and try again.";
}
