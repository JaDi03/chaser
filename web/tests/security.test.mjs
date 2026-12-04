import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildCspHeader,
  explorerAddressUrl,
  explorerTxUrl,
  safeExternalUrl,
} from "../src/lib/security.ts";
import {
  assertSafePublicUrl,
  MAX_CLIENT_PRICES,
  sanitizeHistory,
  sanitizeNetwork,
} from "../scripts/sync-config.mjs";
import { formatChaserError } from "../src/lib/errors.ts";
import {
  computeDepositQuote,
  computeUncollectedFees,
  floorTick,
  getSqrtPriceAtTick,
  parseTokenAmount,
  Q96,
  Q128,
} from "../src/lib/v4-math.ts";

const testsDir = path.dirname(fileURLToPath(import.meta.url));
const webDir = path.resolve(testsDir, "..");

test("safeExternalUrl refuses dangerous schemes, cleartext HTTP in prod, credentials, and control chars", () => {
  assert.equal(safeExternalUrl("javascript:alert(1)", { allowLocalHttp: false }), null);
  assert.equal(safeExternalUrl("data:text/html,<script>alert(1)</script>", { allowLocalHttp: false }), null);
  assert.equal(safeExternalUrl("vbscript:msgbox(1)", { allowLocalHttp: false }), null);
  assert.equal(safeExternalUrl("http://example.com", { allowLocalHttp: false }), null);
  assert.equal(safeExternalUrl("http://localhost:3000", { allowLocalHttp: false }), null);
  assert.equal(safeExternalUrl("http://example.com", { allowLocalHttp: true }), null);
  assert.equal(safeExternalUrl("https://user:pass@example.com", { allowLocalHttp: false }), null);
  assert.equal(safeExternalUrl("https://app.chaser.xyz@evil.example", { allowLocalHttp: false }), null);
  assert.equal(safeExternalUrl("https://example.com\nX-Injected: 1", { allowLocalHttp: false }), null);
  assert.equal(safeExternalUrl("", { allowLocalHttp: false }), null);
  assert.equal(safeExternalUrl(null, { allowLocalHttp: false }), null);

  assert.equal(
    safeExternalUrl("https://app.chaser.example/vault", { allowLocalHttp: false }),
    "https://app.chaser.example/vault"
  );
  assert.equal(
    safeExternalUrl("http://localhost:3000", { allowLocalHttp: true }),
    "http://localhost:3000/"
  );
});

test("explorerAddressUrl refuses invalid addresses, trailing newlines, and base query/fragment injection", () => {
  const validAddr = "0x2588abA4D7a3cA6c705631c8Bc4BaF8C948b994C";
  assert.equal(explorerAddressUrl("https://sepolia.uniscan.xyz", `${validAddr}\n`), null);
  assert.equal(explorerAddressUrl("https://sepolia.uniscan.xyz", "0x1234"), null);
  assert.equal(explorerAddressUrl("https://sepolia.uniscan.xyz", "../admin"), null);
  assert.equal(explorerAddressUrl("javascript:alert(1)", validAddr), null);
  assert.equal(explorerAddressUrl("http://sepolia.uniscan.xyz", validAddr), null);
  assert.equal(explorerAddressUrl("https://user@sepolia.uniscan.xyz", validAddr), null);

  assert.equal(
    explorerAddressUrl("https://sepolia.uniscan.xyz/path?foo=bar#hash", validAddr),
    `https://sepolia.uniscan.xyz/address/${validAddr}`
  );
  assert.equal(
    explorerAddressUrl("https://lasna.reactscan.net", validAddr),
    `https://lasna.reactscan.net/address/${validAddr}`
  );
});

test("buildCspHeader enforces strict prod nonce CSP and dedicated SVG CSP", () => {
  const prodHtml = buildCspHeader({ pathname: "/", nonce: "abc123==", isDev: false });
  assert.match(prodHtml, /script-src 'self' 'nonce-abc123==' 'strict-dynamic';/);
  assert.doesNotMatch(prodHtml, /unsafe-eval/);
  assert.match(prodHtml, /style-src-elem 'self' 'nonce-abc123=='/);
  assert.match(prodHtml, /style-src-attr 'unsafe-inline'/);
  assert.match(prodHtml, /connect-src 'self';/);
  assert.match(prodHtml, /frame-ancestors 'none'/);
  assert.match(prodHtml, /upgrade-insecure-requests/);

  const svgCsp = buildCspHeader({ pathname: "/brand/chaser-mark.svg", nonce: "abc", isDev: false });
  assert.equal(
    svgCsp,
    "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none';"
  );
});

test("proxy matcher has no prefetch bypass and generated networks omit gate1 and proof.json", () => {
  const proxySrc = readFileSync(path.join(webDir, "src", "proxy.ts"), "utf8");
  assert.doesNotMatch(proxySrc, /next-router-prefetch/);
  assert.doesNotMatch(proxySrc, /purpose/);
  assert.doesNotMatch(proxySrc, /favicon\.ico/);

  const generatedNetworksPath = path.join(webDir, "src", "generated", "networks.json");
  const generatedProofPath = path.join(webDir, "src", "generated", "proof.json");
  assert.equal(existsSync(generatedNetworksPath), true);
  assert.equal(existsSync(generatedProofPath), false, "stale proof.json must not exist");
  const allowedParamKeys = [
    "callbackGasLimit", "callbackReserveWei", "confirmSeconds", "cooldownSeconds",
    "fee", "maxDeviationTicks", "maxSlippageTicks", "maxVaults", "minLiquidity",
    "pendingTimeoutSeconds", "reactiveFundingWei", "tickSpacing", "widthTicks",
  ];
  const generated = JSON.parse(readFileSync(generatedNetworksPath, "utf8"));
  const entries = Object.entries(generated);
  assert.ok(entries.length > 0, "at least one active network must be synced");
  for (const [key, net] of entries) {
    assert.ok(net.chaser?.factory, `${key} must be an active deployed network`);
    assert.equal("gate1" in (net.chaser ?? {}), false, `${key} must not expose gate1`);
    for (const addr of net.chaser?.demoVaults ?? []) {
      assert.match(addr, /^0x[a-fA-F0-9]{40}$/, `${key} demoVault must be a valid address`);
    }
    if (net.chaser?.params) {
      assert.deepEqual(Object.keys(net.chaser.params).sort(), allowedParamKeys);
    }
    for (const url of [net.rpcUrl, net.explorer, net.reactive?.rpcUrl, net.reactive?.explorer]) {
      if (!url) continue;
      const parsed = new URL(url);
      assert.equal(parsed.protocol, "https:");
      assert.equal(parsed.username, "");
      assert.equal(parsed.password, "");
      assert.equal(parsed.search, "");
      assert.equal(parsed.hash, "");
    }
  }
});

test("sync-config refuses unsafe public URLs, strips extra params/gate1, and validates demoVaults", () => {
  assert.throws(() => assertSafePublicUrl("http://rpc.example", "rpc", { required: true }));
  assert.throws(() => assertSafePublicUrl("https://user:pass@rpc.example", "rpc"));
  assert.throws(() => assertSafePublicUrl("https://rpc.example/?key=secret", "rpc"));
  assert.throws(() => assertSafePublicUrl("https://rpc.example/#frag", "rpc"));
  assert.throws(() => assertSafePublicUrl("https://rpc.example/\nX: 1", "rpc"));
  assert.throws(() => assertSafePublicUrl(null, "rpc", { required: true }));
  assert.equal(assertSafePublicUrl(null, "opt"), null);

  const raw = JSON.parse(
    readFileSync(path.resolve(webDir, "..", "config", "networks", "unichain-sepolia.json"), "utf8")
  );
  raw.chaser.params.leakedSecret = "nope";
  const cleaned = sanitizeNetwork(raw, "test");
  assert.equal("gate1" in cleaned.chaser, false);
  assert.equal("leakedSecret" in cleaned.chaser.params, false);

  const badVault = structuredClone(raw);
  badVault.chaser.demoVaults = ["javascript:alert(1)"];
  assert.throws(() => sanitizeNetwork(badVault, "bad-vault"));
});

test("sync-config accepts a chart index only for the network's own factory and pool, with valid rows", () => {
  const network = sanitizeNetwork(
    JSON.parse(readFileSync(path.resolve(webDir, "..", "config", "networks", "unichain-sepolia.json"), "utf8")),
    "test"
  );
  const vault = "0x99b363F2266039dE15e8Ea89a7B9ee996aC649C7";
  const tx = `0x${"ab".repeat(32)}`;
  const good = {
    factory: network.chaser.factory,
    poolId: network.chaser.pool.poolId,
    fromBlock: 100,
    toBlock: 200,
    toBlockTimestamp: 1_700_000_000,
    vaults: [[110, vault, "0x00000000000000000000000000000000000000a1"]],
    moves: [[150, vault, -960, 0, tx]],
    prices: [[120, -480, "1000"]],
    extra: "dropped",
  };
  const cleaned = sanitizeHistory(good, network, "test");
  assert.equal("extra" in cleaned, false);
  assert.deepEqual(cleaned.moves, good.moves);
  assert.deepEqual(cleaned.vaults, good.vaults);

  // only the newest price points reach the app bundle
  const many = Array.from({ length: MAX_CLIENT_PRICES + 3 }, (_, i) => [100 + (i % 100), -480, String(i)]);
  const trimmed = sanitizeHistory({ ...good, prices: many }, network, "test");
  assert.equal(trimmed.prices.length, MAX_CLIENT_PRICES);
  assert.deepEqual(trimmed.prices.at(-1), many.at(-1));
  assert.deepEqual(trimmed.prices[0], many[3]);

  // the bundle keeps exactly as many points as the chart keeps, so neither cuts the other short
  const hookSrc = readFileSync(path.join(webDir, "src", "hooks", "use-chaser-data.ts"), "utf8");
  const hookMax = Number(hookSrc.match(/const MAX_HISTORY_POINTS = (\d+);/)?.[1]);
  assert.equal(MAX_CLIENT_PRICES, hookMax);

  const variants = [
    { factory: vault },
    { poolId: `0x${"00".repeat(32)}` },
    { toBlock: 50 },
    { moves: [[250, vault, -960, 0, tx]] },
    { vaults: undefined },
    { vaults: [[110, vault, "not-an-owner"]] },
    { vaults: [[300, vault, vault]] },
    { moves: [[150, "<script>", -960, 0, tx]] },
    { moves: [[150, vault, -960, 0, "0x01"]] },
    { prices: [[120, 900000, "1000"]] },
    { prices: [[120, -480, "-5"]] },
    { prices: [[120, -480]] },
  ];
  for (const patch of variants) {
    assert.throws(() => sanitizeHistory({ ...good, ...patch }, network, "test"), JSON.stringify(patch));
  }
});

test("explorerTxUrl refuses invalid hashes, cleartext HTTP, credentials, and path injection", () => {
  const validHash =
    "0x418001646cea556a7fdf618764646fb1268fba879d38696c1b05428a1ac43542";
  assert.equal(explorerTxUrl("https://sepolia.uniscan.xyz", `${validHash}\n`), null);
  assert.equal(explorerTxUrl("https://sepolia.uniscan.xyz", "0x1234"), null);
  assert.equal(explorerTxUrl("https://sepolia.uniscan.xyz", "../admin"), null);
  assert.equal(explorerTxUrl("javascript:alert(1)", validHash), null);
  assert.equal(explorerTxUrl("http://sepolia.uniscan.xyz", validHash), null);
  assert.equal(explorerTxUrl("https://user@sepolia.uniscan.xyz", validHash), null);
  assert.equal(
    explorerTxUrl("https://sepolia.uniscan.xyz/path?x=1#y", validHash),
    `https://sepolia.uniscan.xyz/tx/${validHash}`
  );
});

test("buildCspHeader allows sanitized HTTPS/WSS connect-src on /app and blocks unsafe origins", () => {
  const appCsp = buildCspHeader({
    pathname: "/app",
    nonce: "nonce123==",
    isDev: false,
    connectOrigins: [
      "https://sepolia.unichain.org/rpc?secret=1",
      "https://lasna-rpc.rnk.dev/",
      "http://evil.example",
      "javascript:alert(1)",
      "https://user:pass@evil.example",
      "https://evil.example; script-src 'unsafe-inline'",
    ],
  });
  assert.match(
    appCsp,
    /connect-src 'self' https:\/\/lasna-rpc\.rnk\.dev https:\/\/sepolia\.unichain\.org;/
  );
  assert.doesNotMatch(appCsp, /evil\.example/);
  assert.doesNotMatch(appCsp, /secret=1/);
});

test("parseTokenAmount rejects malformed inputs and v4-math matches Uniswap v4 formulas", () => {
  assert.equal(parseTokenAmount("", 18).ok, false);
  assert.equal(parseTokenAmount("0", 18).ok, false);
  assert.equal(parseTokenAmount("-10", 18).ok, false);
  assert.equal(parseTokenAmount("1,000", 18).ok, false);
  assert.equal(parseTokenAmount("10 00", 18).ok, false);
  assert.equal(parseTokenAmount("1e18", 18).ok, false);
  assert.equal(parseTokenAmount("1.0000000000000000001", 18).ok, false);

  const parsed = parseTokenAmount("12.5", 18);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.value, 12_500_000_000_000_000_000n);
  }

  assert.equal(getSqrtPriceAtTick(0), Q96);
  assert.equal(floorTick(-1, 60), -60);
  assert.equal(floorTick(59, 60), 0);
  assert.equal(floorTick(-60, 60), -60);

  const quote = computeDepositQuote({
    sqrtPriceX96: Q96,
    tick: 0,
    tickSpacing: 60,
    widthTicks: 960,
    amount0: 100n * 10n ** 18n,
  });
  assert.equal(quote.tickLower, -480);
  assert.equal(quote.tickUpper, 480);
  assert.ok(quote.amount1 > 99n * 10n ** 18n && quote.amount1 < 101n * 10n ** 18n);
  assert.ok(quote.liquidity > 0n);

  // Verify uint256 wraparound subtraction for feeGrowthInside
  const fees = computeUncollectedFees({
    liquidity: 1000n,
    feeGrowthInside0X128: 5n * Q128,
    feeGrowthInside0LastX128: (1n << 256n) - 3n * Q128,
    feeGrowthInside1X128: 2n * Q128,
    feeGrowthInside1LastX128: Q128,
  });
  assert.equal(fees.fees0, 8000n);
  assert.equal(fees.fees1, 1000n);
});

test("formatChaserError maps contract errors and never leaks raw RPC URLs", () => {
  assert.match(formatChaserError(new Error("Execution reverted: PriceMoved(100, 0)")), /slippage/i);
  assert.match(formatChaserError(new Error("PoolFull()")), /cap/i);
  assert.match(formatChaserError(new Error("PauseTooSoon()")), /10 minutes/i);
  const noWallet = new Error("Provider not found.");
  noWallet.name = "ProviderNotFoundError";
  assert.match(formatChaserError(noWallet), /no browser wallet found/i);
  const rpcLeak = formatChaserError(
    new Error("HTTP request failed at https://sepolia.unichain.org/v1/key123 429 rate limit")
  );
  assert.doesNotMatch(rpcLeak, /unichain\.org|key123/i);
  assert.match(rpcLeak, /RPC/i);
});
