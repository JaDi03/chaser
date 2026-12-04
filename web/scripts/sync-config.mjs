import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const webDir = path.resolve(scriptDir, "..");
const repoDir = path.resolve(webDir, "..");
const networksDir = path.join(repoDir, "config", "networks");
const historyDir = path.join(repoDir, "config", "history");
const generatedDir = path.join(webDir, "src", "generated");

const ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;
const BYTES32_RE = /^0x[a-fA-F0-9]{64}$/;
// matches MAX_HISTORY_POINTS in web/src/hooks/use-chaser-data.ts
export const MAX_CLIENT_PRICES = 5000;
const UINT_RE = /^\d+$/;

export function assertSafePublicUrl(raw, label, { required = false } = {}) {
  if (raw === null || raw === undefined) {
    if (required) throw new Error(`Missing required URL for ${label}`);
    return null;
  }
  if (typeof raw !== "string" || /[\r\n\0]/.test(raw)) {
    throw new Error(`Invalid URL for ${label}`);
  }
  const parsed = new URL(raw);
  if (parsed.protocol !== "https:") {
    throw new Error(`Non-HTTPS URL refused for ${label}: ${parsed.protocol}`);
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new Error(`Credentialed, query, or fragment URL refused for ${label}`);
  }
  return parsed.toString();
}

function assertHex(raw, regex, label, required) {
  if (raw === null || raw === undefined) {
    if (required) throw new Error(`Missing required hex value for ${label}`);
    return null;
  }
  if (typeof raw !== "string" || !regex.test(raw)) {
    throw new Error(`Invalid hex value for ${label}`);
  }
  return raw;
}

function assertFiniteInt(raw, label) {
  if (typeof raw !== "number" || !Number.isInteger(raw)) {
    throw new Error(`Invalid integer for ${label}`);
  }
  return raw;
}

function assertUintString(raw, label) {
  if (typeof raw !== "string" || !UINT_RE.test(raw)) {
    throw new Error(`Invalid uint string for ${label}`);
  }
  return raw;
}

export function sanitizeParams(raw, key) {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error(`Invalid params object for ${key}`);
  }
  return {
    fee: assertFiniteInt(raw.fee, `${key}.params.fee`),
    tickSpacing: assertFiniteInt(raw.tickSpacing, `${key}.params.tickSpacing`),
    widthTicks: assertFiniteInt(raw.widthTicks, `${key}.params.widthTicks`),
    cooldownSeconds: assertFiniteInt(raw.cooldownSeconds, `${key}.params.cooldownSeconds`),
    maxVaults: assertFiniteInt(raw.maxVaults, `${key}.params.maxVaults`),
    minLiquidity: assertUintString(raw.minLiquidity, `${key}.params.minLiquidity`),
    callbackGasLimit: assertFiniteInt(raw.callbackGasLimit, `${key}.params.callbackGasLimit`),
    pendingTimeoutSeconds: assertFiniteInt(raw.pendingTimeoutSeconds, `${key}.params.pendingTimeoutSeconds`),
    callbackReserveWei: assertUintString(raw.callbackReserveWei, `${key}.params.callbackReserveWei`),
    reactiveFundingWei: assertUintString(raw.reactiveFundingWei, `${key}.params.reactiveFundingWei`),
    confirmSeconds: assertFiniteInt(raw.confirmSeconds, `${key}.params.confirmSeconds`),
    maxDeviationTicks: assertFiniteInt(raw.maxDeviationTicks, `${key}.params.maxDeviationTicks`),
    maxSlippageTicks: assertFiniteInt(raw.maxSlippageTicks, `${key}.params.maxSlippageTicks`),
  };
}

export function sanitizeNetwork(raw, key) {
  const uniswap = raw.uniswap ?? {};
  const reactive = raw.reactive ?? {};
  const chaser = raw.chaser ?? {};
  return {
    name: String(raw.name),
    chainId: assertFiniteInt(raw.chainId, `${key}.chainId`),
    testnet: Boolean(raw.testnet),
    rpcUrl: assertSafePublicUrl(raw.rpcUrl, `${key}.rpcUrl`, { required: true }),
    explorer: assertSafePublicUrl(raw.explorer, `${key}.explorer`, { required: true }),
    uniswap: {
      poolManager: assertHex(uniswap.poolManager, ADDRESS_RE, `${key}.uniswap.poolManager`, true),
      positionManager: assertHex(uniswap.positionManager, ADDRESS_RE, `${key}.uniswap.positionManager`, true),
      stateView: assertHex(uniswap.stateView, ADDRESS_RE, `${key}.uniswap.stateView`, true),
      permit2: assertHex(uniswap.permit2, ADDRESS_RE, `${key}.uniswap.permit2`, true),
    },
    reactive: {
      chainId: assertFiniteInt(reactive.chainId, `${key}.reactive.chainId`),
      rpcUrl: assertSafePublicUrl(reactive.rpcUrl, `${key}.reactive.rpcUrl`, { required: true }),
      explorer: assertSafePublicUrl(reactive.explorer, `${key}.reactive.explorer`),
      systemContract: assertHex(reactive.systemContract, ADDRESS_RE, `${key}.reactive.systemContract`, true),
      callbackProxy: assertHex(reactive.callbackProxy, ADDRESS_RE, `${key}.reactive.callbackProxy`, true),
    },
    chaser: {
      factory: assertHex(chaser.factory, ADDRESS_RE, `${key}.chaser.factory`, false),
      reactive: assertHex(chaser.reactive, ADDRESS_RE, `${key}.chaser.reactive`, false),
      deployBlock:
        chaser.deployBlock === undefined || chaser.deployBlock === null
          ? null
          : assertFiniteInt(chaser.deployBlock, `${key}.chaser.deployBlock`),
      demoVaults:
        chaser.demoVaults === undefined || chaser.demoVaults === null
          ? []
          : Array.isArray(chaser.demoVaults)
            ? chaser.demoVaults.map((v, i) => assertHex(v, ADDRESS_RE, `${key}.chaser.demoVaults[${i}]`, true))
            : (() => {
                throw new Error(`Invalid demoVaults for ${key}`);
              })(),
      pool: chaser.pool
        ? {
            token0: assertHex(chaser.pool.token0, ADDRESS_RE, `${key}.chaser.pool.token0`, true),
            token1: assertHex(chaser.pool.token1, ADDRESS_RE, `${key}.chaser.pool.token1`, true),
            poolId: assertHex(chaser.pool.poolId, BYTES32_RE, `${key}.chaser.pool.poolId`, true),
            swapper: assertHex(chaser.pool.swapper, ADDRESS_RE, `${key}.chaser.pool.swapper`, true),
          }
        : null,
      params: sanitizeParams(chaser.params, key),
    },
  };
}

const MAX_ABS_TICK = 887272;

function assertTick(raw, label) {
  const tick = assertFiniteInt(raw, label);
  if (Math.abs(tick) > MAX_ABS_TICK) throw new Error(`Tick out of range for ${label}`);
  return tick;
}

function assertBlockIn(raw, from, to, label) {
  const block = assertFiniteInt(raw, label);
  if (block < from || block > to) throw new Error(`Block outside the index range for ${label}`);
  return block;
}

// The chart index must belong to the network's current factory and pool, or the chart would show another deployment
export function sanitizeHistory(raw, network, key) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error(`Invalid history object for ${key}`);
  }
  const factory = assertHex(raw.factory, ADDRESS_RE, `${key}.history.factory`, true);
  const poolId = assertHex(raw.poolId, BYTES32_RE, `${key}.history.poolId`, true);
  if (
    !network.chaser.factory ||
    !network.chaser.pool ||
    factory.toLowerCase() !== network.chaser.factory.toLowerCase() ||
    poolId.toLowerCase() !== network.chaser.pool.poolId.toLowerCase()
  ) {
    throw new Error(`History for ${key} belongs to another factory or pool; run pnpm history ${key}`);
  }
  const fromBlock = assertFiniteInt(raw.fromBlock, `${key}.history.fromBlock`);
  const toBlock = assertFiniteInt(raw.toBlock, `${key}.history.toBlock`);
  if (toBlock < fromBlock) throw new Error(`Invalid block range for ${key}.history`);
  const toBlockTimestamp = assertFiniteInt(raw.toBlockTimestamp, `${key}.history.toBlockTimestamp`);
  if (!Array.isArray(raw.vaults) || !Array.isArray(raw.moves) || !Array.isArray(raw.prices)) {
    throw new Error(`Invalid history rows for ${key}`);
  }
  const vaults = raw.vaults.map((row, i) => {
    const label = `${key}.history.vaults[${i}]`;
    if (!Array.isArray(row) || row.length !== 3) throw new Error(`Invalid row for ${label}`);
    return [
      assertBlockIn(row[0], fromBlock, toBlock, label),
      assertHex(row[1], ADDRESS_RE, label, true),
      assertHex(row[2], ADDRESS_RE, label, true),
    ];
  });
  const moves = raw.moves.map((row, i) => {
    const label = `${key}.history.moves[${i}]`;
    if (!Array.isArray(row) || row.length !== 5) throw new Error(`Invalid row for ${label}`);
    return [
      assertBlockIn(row[0], fromBlock, toBlock, label),
      assertHex(row[1], ADDRESS_RE, label, true),
      assertTick(row[2], label),
      assertTick(row[3], label),
      assertHex(row[4], BYTES32_RE, label, true),
    ];
  });
  const prices = raw.prices.map((row, i) => {
    const label = `${key}.history.prices[${i}]`;
    if (!Array.isArray(row) || row.length !== 3) throw new Error(`Invalid row for ${label}`);
    return [assertBlockIn(row[0], fromBlock, toBlock, label), assertTick(row[1], label), assertUintString(row[2], label)];
  });
  // the app keeps only its newest price points, so older ones would only make the page heavier
  return { factory, poolId, fromBlock, toBlock, toBlockTimestamp, vaults, moves, prices: prices.slice(-MAX_CLIENT_PRICES) };
}

export function syncConfig() {
  if (!existsSync(networksDir)) {
    throw new Error(
      `Missing network configs directory at ${networksDir}. Ensure repository root files are available during build.`
    );
  }
  mkdirSync(generatedDir, { recursive: true });
  rmSync(path.join(generatedDir, "proof.json"), { force: true });
  const networkFiles = readdirSync(networksDir)
    .filter((name) => name.endsWith(".json"))
    .sort();
  const networks = {};
  for (const file of networkFiles) {
    const key = file.slice(0, -".json".length);
    const raw = JSON.parse(readFileSync(path.join(networksDir, file), "utf8"));
    if (!raw?.chaser?.factory) continue;
    networks[key] = sanitizeNetwork(raw, key);
  }
  writeFileSync(path.join(generatedDir, "networks.json"), `${JSON.stringify(networks, null, 2)}\n`, "utf8");

  const histories = {};
  for (const [key, network] of Object.entries(networks)) {
    const file = path.join(historyDir, `${key}.json`);
    if (!existsSync(file)) continue;
    histories[key] = sanitizeHistory(JSON.parse(readFileSync(file, "utf8")), network, key);
  }
  writeFileSync(path.join(generatedDir, "history.json"), `${JSON.stringify(histories)}\n`, "utf8");
}

const entryPath = process.argv[1] ? path.resolve(process.argv[1]) : "";
const selfPath = path.resolve(fileURLToPath(import.meta.url));
const isMain = process.platform === "win32" ? entryPath.toLowerCase() === selfPath.toLowerCase() : entryPath === selfPath;
if (isMain) syncConfig();
