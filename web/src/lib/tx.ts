import type { Hash, PublicClient, TransactionReceipt } from "viem";

// A mined transaction that reverted: the receipt arrives, but nothing it asked for happened
export class TransactionRevertedError extends Error {
  readonly hash: Hash;

  constructor(hash: Hash) {
    super("Transaction reverted on-chain");
    this.name = "TransactionRevertedError";
    this.hash = hash;
  }
}

// Every flow waits for its transactions here, so a revert always stops the flow and reaches the user
export async function waitForSuccess(
  client: Pick<PublicClient, "waitForTransactionReceipt">,
  hash: Hash
): Promise<TransactionReceipt> {
  const receipt = await client.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") {
    throw new TransactionRevertedError(hash);
  }
  return receipt;
}
