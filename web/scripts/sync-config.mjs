import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const webDir = path.resolve(scriptDir, "..");
const repoDir = path.resolve(webDir, "..");
const networksDir = path.join(repoDir, "config", "networks");
const generatedDir = path.join(webDir, "src", "generated");

if (!existsSync(networksDir)) {
  throw new Error(
    `Missing network configs directory at ${networksDir}. Ensure repository root files are available during build.`
  );
}

mkdirSync(generatedDir, { recursive: true });

function assertSafePublicUrl(raw, label) {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== "string") {
    throw new Error(`Invalid URL type for ${label}`);
  }
  const parsed = new URL(raw);
  if (parsed.protocol !== "https:") {
    throw new Error(`Non-HTTPS URL refused for ${label}: ${parsed.protocol}`);
  }
  if (parsed.username || parsed.password || parsed.search) {
    throw new Error(`Credentialed or query-string URL refused for ${label}`);
  }
  return parsed.toString();
}

function sanitizeNetwork(raw, key) {
  const uniswap = raw.uniswap ?? {};
  const reactive = raw.reactive ?? {};
  const chaser = raw.chaser ?? {};
  return {
    name: String(raw.name),
    chainId: Number(raw.chainId),
    testnet: Boolean(raw.testnet),
    rpcUrl: assertSafePublicUrl(raw.rpcUrl, `${key}.rpcUrl`),
    explorer: assertSafePublicUrl(raw.explorer, `${key}.explorer`),
    uniswap: {
      poolManager: uniswap.poolManager ?? null,
      positionManager: uniswap.positionManager ?? null,
      stateView: uniswap.stateView ?? null,
      permit2: uniswap.permit2 ?? null,
    },
    reactive: {
      chainId: Number(reactive.chainId),
      rpcUrl: assertSafePublicUrl(reactive.rpcUrl, `${key}.reactive.rpcUrl`),
      explorer: assertSafePublicUrl(reactive.explorer, `${key}.reactive.explorer`),
      systemContract: reactive.systemContract ?? null,
      callbackProxy: reactive.callbackProxy ?? null,
    },
    chaser: {
      factory: chaser.factory ?? null,
      reactive: chaser.reactive ?? null,
      demoVaults: Array.isArray(chaser.demoVaults) ? chaser.demoVaults : [],
      pool: chaser.pool
        ? {
            token0: chaser.pool.token0,
            token1: chaser.pool.token1,
            poolId: chaser.pool.poolId,
            swapper: chaser.pool.swapper,
          }
        : null,
      params: chaser.params ?? null,
    },
  };
}

const networkFiles = readdirSync(networksDir)
  .filter((name) => name.endsWith(".json"))
  .sort();

const networks = {};
for (const file of networkFiles) {
  const key = file.slice(0, -".json".length);
  const raw = JSON.parse(readFileSync(path.join(networksDir, file), "utf8"));
  networks[key] = sanitizeNetwork(raw, key);
}

writeFileSync(
  path.join(generatedDir, "networks.json"),
  `${JSON.stringify(networks, null, 2)}\n`,
  "utf8"
);
