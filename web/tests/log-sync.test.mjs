import test from "node:test";
import assert from "node:assert/strict";
import {
  applyPoll,
  createLogSyncState,
  fetchContiguous,
  loadLogCache,
  planLogRanges,
  planPoll,
  retryDelayMs,
  saveLogCache,
  tailProgress,
} from "../src/lib/log-sync.ts";

const LIMITS = {
  headRanges: 4,
  maxRanges: 6,
  minWindowBlocks: 100n,
  failuresBeforeSplit: 3,
  retryBaseMs: 15_000,
  retryMaxMs: 120_000,
};
const ok = async (ranges) => fetchContiguous(ranges, async (r) => r, 4);
const failAt = (from) => async (ranges) =>
  fetchContiguous(ranges, async (r) => {
    if (r.from === from) throw new Error("429");
    return r;
  }, 4);

async function poll(state, tip, headFetch = ok, tailFetch = ok, now = 0) {
  const plan = planPoll(state, tip, LIMITS);
  const headRes = plan.head.length ? await headFetch(plan.head) : null;
  const tailRes = plan.tail.length ? await tailFetch(plan.tail) : null;
  return { plan, state: applyPoll(state, plan, headRes, tailRes, now, LIMITS) };
}

test("log ranges never overlap and cover every block after the cursor", () => {
  const ranges = planLogRanges(1000n, 3700n, 900n, 16);
  assert.deepEqual(ranges.map((r) => [r.from, r.to]), [[1001n, 1900n], [1901n, 2800n], [2801n, 3700n]]);
  assert.deepEqual(planLogRanges(5000n, 4000n, 900n, 16), []);
});

test("the first poll reads the newest blocks first, then the gap behind them", async () => {
  const state = createLogSyncState(0n, 900n);
  const { plan, state: next } = await poll(state, 100_000n);
  assert.equal(plan.head[0].from, 100_000n - 4n * 900n + 1n);
  assert.equal(plan.head.at(-1).to, 100_000n);
  assert.equal(plan.tail[0].from, 1n);
  assert.equal(plan.head.length + plan.tail.length, LIMITS.maxRanges);
  assert.equal(next.headCursor, 100_000n);
  assert.equal(next.tailCursor, 1800n);
  assert.ok(tailProgress(next) > 0 && tailProgress(next) < 1);
});

test("the tail catches up with the head and both merge into one cursor without holes", async () => {
  let state = createLogSyncState(0n, 900n);
  let tip = 20_000n;
  const seen = [];
  const record = async (ranges) => {
    seen.push(...ranges);
    return ok(ranges);
  };
  for (let i = 0; i < 20 && (state.headFloor !== null || state.tailCursor < tip); i++) {
    ({ state } = await poll(state, tip, record, record));
    tip += 15n;
  }
  assert.equal(state.headFloor, null);
  assert.equal(state.tailCursor, tip - 15n);
  const sorted = [...seen].sort((a, b) => (a.from < b.from ? -1 : 1));
  for (let i = 1; i < sorted.length; i++) assert.equal(sorted[i].from, sorted[i - 1].to + 1n);
  assert.equal(tailProgress(state), 1);
});

test("a tip behind the cursor asks for nothing and keeps the index cut-off", async () => {
  const state = createLogSyncState(50_000n, 900n);
  const { plan, state: next } = await poll(state, 49_000n);
  assert.deepEqual(plan.head, []);
  assert.deepEqual(plan.tail, []);
  assert.equal(next.tailCursor, 50_000n);
});

test("a failed range waits longer each time, then is split, then is skipped at the smallest size", async () => {
  let state = createLogSyncState(0n, 400n);
  const tip = 4000n;
  // fail the first tail range repeatedly; the head covers the newest blocks
  for (let i = 0; i < 3; i++) ({ state } = await poll(state, tip, ok, failAt(1n), i));
  assert.equal(state.windowBlocks, 200n);
  assert.equal(state.consecutiveFailures, 3);
  assert.equal(state.retryAt, 2 + retryDelayMs(3, 15_000, 120_000));
  for (let i = 0; i < 3; i++) ({ state } = await poll(state, tip, ok, failAt(1n), 10 + i));
  assert.equal(state.windowBlocks, 100n);
  for (let i = 0; i < 3; i++) ({ state } = await poll(state, tip, ok, failAt(1n), 20 + i));
  assert.deepEqual(state.skipped, [{ from: 1n, to: 100n }]);
  assert.equal(state.tailCursor >= 100n, true);
});

test("a head left far behind the tip restarts at the newest blocks", async () => {
  let state = createLogSyncState(0n, 900n);
  ({ state } = await poll(state, 10_000n));
  const { plan } = await poll(state, 200_000n);
  assert.equal(plan.head.at(-1).to, 200_000n);
  assert.equal(plan.head[0].from, 200_000n - 4n * 900n + 1n);
});

test("retry delay grows after each failure and stops at the cap", () => {
  assert.deepEqual([0, 1, 2, 3, 4, 9].map((n) => retryDelayMs(n, 15_000, 120_000)), [0, 15_000, 30_000, 60_000, 120_000, 120_000]);
});

function memoryStorage() {
  const map = new Map();
  return { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, v), map };
}
const vault = "0x99b363F2266039dE15e8Ea89a7B9ee996aC649C7";
const owner = "0x00000000000000000000000000000000000000a1";
const tx = `0x${"ab".repeat(32)}`;
const sample = (state) => ({
  state,
  vaults: [[vault, owner, 140]],
  moves: [[150, vault, -960, 0, tx, 1_700_000_000]],
  prices: [[120, -480, 1.5, 1_700_000_000]],
});

test("the browser cache round-trips the tail coverage and data, never the head", () => {
  const storage = memoryStorage();
  const state = { ...createLogSyncState(1000n, 900n), tailCursor: 5000n, headFloor: 9000n, headCursor: 9900n };
  saveLogCache(storage, "k", sample(state));
  const loaded = loadLogCache(storage, "k", 1000n);
  assert.equal(loaded.state.tailCursor, 5000n);
  assert.equal(loaded.state.headFloor, null);
  assert.deepEqual(loaded.vaults, [[vault, owner, 140]]);
  assert.equal(loaded.moves.length, 1);
});

test("the browser cache is dropped when it is older than the index or any row is malformed", () => {
  const storage = memoryStorage();
  saveLogCache(storage, "k", sample(createLogSyncState(1000n, 900n)));
  assert.equal(loadLogCache(storage, "k", 2000n), null);
  const tampered = JSON.parse(storage.map.get("k"));
  tampered.vaults = [["javascript:alert(1)", owner, 140]];
  storage.setItem("k", JSON.stringify(tampered));
  assert.equal(loadLogCache(storage, "k", 1000n), null);
  tampered.vaults = [[vault, owner, -1]];
  storage.setItem("k", JSON.stringify(tampered));
  assert.equal(loadLogCache(storage, "k", 1000n), null);
  storage.setItem("k", "{not json");
  assert.equal(loadLogCache(storage, "k", 1000n), null);
  assert.equal(loadLogCache(memoryStorage(), "k", 0n), null);
});

test("a cache from the layout without creation blocks is dropped", () => {
  const storage = memoryStorage();
  saveLogCache(storage, "k", sample(createLogSyncState(1000n, 900n)));
  const old = JSON.parse(storage.map.get("k"));
  old.v = 1;
  old.vaults = [[vault, owner]];
  storage.setItem("k", JSON.stringify(old));
  assert.equal(loadLogCache(storage, "k", 1000n), null);
});
