import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const webDir = path.resolve(scriptDir, "..");
const repoDir = path.resolve(webDir, "..");
const networksDir = path.join(repoDir, "config", "networks");
const generatedDir = path.join(webDir, "src", "generated");

const ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;
const BYTES32_RE = /^0x[a-fA-F0-9]{64}$/;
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
}

const entryPath = process.argv[1] ? path.resolve(process.argv[1]) : "";
const selfPath = path.resolve(fileURLToPath(import.meta.url));
const isMain = process.platform === "win32" ? entryPath.toLowerCase() === selfPath.toLowerCase() : entryPath === selfPath;
if (isMain) syncConfig();
