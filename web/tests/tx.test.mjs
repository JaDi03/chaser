import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { TransactionRevertedError, waitForSuccess } from "../src/lib/tx.ts";
import { formatChaserError } from "../src/lib/errors.ts";

const webDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const hash = `0x${"cd".repeat(32)}`;
const clientWith = (status) => ({ waitForTransactionReceipt: async () => ({ status, transactionHash: hash }) });

test("a reverted transaction stops the flow with a typed error", async () => {
  await assert.rejects(waitForSuccess(clientWith("reverted"), hash), (err) => {
    assert.ok(err instanceof TransactionRevertedError);
    assert.equal(err.hash, hash);
    return true;
  });
});

test("a successful transaction returns its receipt", async () => {
  const receipt = await waitForSuccess(clientWith("success"), hash);
  assert.equal(receipt.status, "success");
});

test("the user sees a plain message for a reverted transaction", () => {
  assert.match(formatChaserError(new TransactionRevertedError(hash)), /reverted on-chain/);
});

test("no component waits for a receipt without checking that it succeeded", () => {
  const dir = path.join(webDir, "src");
  const offenders = [];
  const walk = (folder) => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      const full = path.join(folder, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(ts|tsx)$/.test(entry.name) && !full.endsWith(path.join("lib", "tx.ts"))) {
        if (/[wW]aitForTransactionReceipt/.test(readFileSync(full, "utf8"))) offenders.push(path.relative(webDir, full));
      }
    }
  };
  walk(dir);
  assert.deepEqual(offenders, []);
});
