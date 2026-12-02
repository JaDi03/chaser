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

const networkFiles = readdirSync(networksDir)
  .filter((name) => name.endsWith(".json"))
  .sort();

const networks = {};
for (const file of networkFiles) {
  const key = file.slice(0, -".json".length);
  const raw = readFileSync(path.join(networksDir, file), "utf8");
  networks[key] = JSON.parse(raw);
}

writeFileSync(
  path.join(generatedDir, "networks.json"),
  `${JSON.stringify(networks, null, 2)}\n`,
  "utf8"
);

function readOptionalJson(filePath) {
  if (!existsSync(filePath)) return null;
  return JSON.parse(readFileSync(filePath, "utf8"));
}

const proof = {
  backtest: readOptionalJson(path.join(repoDir, "backtest", "results.json")),
  loops: readOptionalJson(path.join(repoDir, "evidence", "loops.json")),
};

writeFileSync(
  path.join(generatedDir, "proof.json"),
  `${JSON.stringify(proof, null, 2)}\n`,
  "utf8"
);
