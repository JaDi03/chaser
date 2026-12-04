// Reads chain logs in two covered segments: the newest blocks first (head), then the gap behind them (tail),
// so recent activity shows at once and older blocks are filled in without reading any block twice

export interface BlockRange {
  from: bigint;
  to: bigint;
}

export interface ContiguousResult<T> {
  results: T[];
  coveredTo: bigint | null;
  failed: boolean;
}

export interface LogSyncState {
  // every block in (startCursor, tailCursor] is read
  startCursor: bigint;
  tailCursor: bigint;
  // the head segment [headFloor, headCursor] is read; both null when it has merged into the tail
  headFloor: bigint | null;
  headCursor: bigint | null;
  windowBlocks: bigint;
  failedFrom: bigint | null;
  failedCount: number;
  consecutiveFailures: number;
  retryAt: number;
  skipped: BlockRange[];
}

export interface PollPlan {
  head: BlockRange[];
  tail: BlockRange[];
  headFloor: bigint;
}

export interface SyncLimits {
  headRanges: number;
  maxRanges: number;
  minWindowBlocks: bigint;
  failuresBeforeSplit: number;
  retryBaseMs: number;
  retryMaxMs: number;
}

// Splits (cursor, tip] into non-overlapping ranges, oldest first, at most maxRanges of them
export function planLogRanges(
  cursor: bigint,
  tip: bigint,
  windowBlocks: bigint,
  maxRanges: number
): BlockRange[] {
  const ranges: BlockRange[] = [];
  for (let from = cursor + 1n; from <= tip && ranges.length < maxRanges; from += windowBlocks) {
    const end = from + windowBlocks - 1n;
    ranges.push({ from, to: end > tip ? tip : end });
  }
  return ranges;
}

// Fetches ranges a few at a time and keeps only the unbroken prefix that succeeded
export async function fetchContiguous<T>(
  ranges: BlockRange[],
  fetchRange: (range: BlockRange) => Promise<T>,
  concurrency: number
): Promise<ContiguousResult<T>> {
  const results: T[] = [];
  let coveredTo: bigint | null = null;
  for (let i = 0; i < ranges.length; i += concurrency) {
    const group = ranges.slice(i, i + concurrency);
    const settled = await Promise.allSettled(group.map((r) => fetchRange(r)));
    for (let k = 0; k < settled.length; k++) {
      const outcome = settled[k];
      if (outcome.status !== "fulfilled") {
        return { results, coveredTo, failed: true };
      }
      results.push(outcome.value);
      coveredTo = group[k].to;
    }
  }
  return { results, coveredTo, failed: false };
}

// Waits longer after each consecutive failure so a rate-limited RPC is not hammered
export function retryDelayMs(consecutiveFailures: number, baseMs: number, maxMs: number): number {
  if (consecutiveFailures <= 0) return 0;
  return Math.min(maxMs, baseMs * 2 ** (consecutiveFailures - 1));
}

export function createLogSyncState(cursor: bigint, windowBlocks: bigint): LogSyncState {
  return {
    startCursor: cursor,
    tailCursor: cursor,
    headFloor: null,
    headCursor: null,
    windowBlocks,
    failedFrom: null,
    failedCount: 0,
    consecutiveFailures: 0,
    retryAt: 0,
    skipped: [],
  };
}

export function planPoll(state: LogSyncState, tip: bigint, limits: SyncLimits): PollPlan {
  const headSpan = BigInt(limits.headRanges) * state.windowBlocks;
  const newestFloor = tip - headSpan + 1n;
  // a head left far behind the tip (hidden tab, long outage) restarts at the newest blocks; the tail rereads the rest
  const headStale = state.headCursor !== null && tip - state.headCursor > headSpan;
  const keptFloor = headStale ? null : state.headFloor;
  const keptCursor = headStale ? null : state.headCursor;
  const headFloor =
    keptFloor ?? (newestFloor > state.tailCursor + 1n ? newestFloor : state.tailCursor + 1n);
  const head = planLogRanges(keptCursor ?? headFloor - 1n, tip, state.windowBlocks, limits.maxRanges);
  const tailEnd = headFloor - 1n;
  const tail =
    state.tailCursor < tailEnd
      ? planLogRanges(state.tailCursor, tailEnd, state.windowBlocks, limits.maxRanges - head.length)
      : [];
  return { head, tail, headFloor };
}

function firstFailed(ranges: BlockRange[], res: ContiguousResult<unknown> | null): BlockRange | null {
  if (!res || !res.failed) return null;
  if (res.coveredTo === null) return ranges[0] ?? null;
  return ranges.find((r) => r.from === (res.coveredTo as bigint) + 1n) ?? null;
}

export function applyPoll(
  state: LogSyncState,
  plan: PollPlan,
  headRes: ContiguousResult<unknown> | null,
  tailRes: ContiguousResult<unknown> | null,
  nowMs: number,
  limits: SyncLimits
): LogSyncState {
  const next: LogSyncState = { ...state, skipped: [...state.skipped] };
  if (plan.head.length > 0 && headRes && headRes.coveredTo !== null) {
    next.headFloor = plan.headFloor;
    next.headCursor = headRes.coveredTo;
  } else if (state.headFloor !== null && plan.headFloor !== state.headFloor) {
    // the head restarted at the newest blocks but nothing new was read yet
    next.headFloor = null;
    next.headCursor = null;
  }
  if (plan.tail.length > 0 && tailRes && tailRes.coveredTo !== null) {
    next.tailCursor = tailRes.coveredTo;
  }

  const headFail = firstFailed(plan.head, headRes);
  const failed = headFail ?? firstFailed(plan.tail, tailRes);
  if (failed) {
    next.consecutiveFailures += 1;
    next.retryAt = nowMs + retryDelayMs(next.consecutiveFailures, limits.retryBaseMs, limits.retryMaxMs);
    next.failedCount = next.failedFrom === failed.from ? next.failedCount + 1 : 1;
    next.failedFrom = failed.from;
    if (next.failedCount >= limits.failuresBeforeSplit) {
      if (next.windowBlocks > limits.minWindowBlocks) {
        const half = next.windowBlocks / 2n;
        next.windowBlocks = half > limits.minWindowBlocks ? half : limits.minWindowBlocks;
      } else {
        // a range that keeps failing at the smallest size is skipped and recorded, so nothing after it stalls
        next.skipped.push(failed);
        if (headFail) {
          next.headFloor = next.headFloor ?? plan.headFloor;
          next.headCursor = failed.to;
        } else {
          next.tailCursor = failed.to;
        }
        next.retryAt = nowMs;
      }
      next.failedFrom = null;
      next.failedCount = 0;
    }
  } else if (plan.head.length + plan.tail.length > 0) {
    next.consecutiveFailures = 0;
    next.failedFrom = null;
    next.failedCount = 0;
  }

  if (next.headFloor !== null && next.headCursor !== null && next.tailCursor >= next.headFloor - 1n) {
    next.tailCursor = next.headCursor;
    next.headFloor = null;
    next.headCursor = null;
  }
  return next;
}

// Share of the gap between the index and the head that is already read, from 0 to 1
export function tailProgress(state: LogSyncState): number {
  if (state.headFloor === null) return 1;
  const total = state.headFloor - 1n - state.startCursor;
  if (total <= 0n) return 1;
  return Number(state.tailCursor - state.startCursor) / Number(total);
}

// ---- browser cache of what was read, validated on load ----

export interface CachedLogs {
  state: LogSyncState;
  // vault, owner, block it was created in
  vaults: Array<[string, string, number]>;
  moves: Array<[number, string, number, number, string, number]>;
  prices: Array<[number, number, number, number]>;
}

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;
const HASH_RE = /^0x[a-fA-F0-9]{64}$/;
const UINT_RE = /^\d+$/;
const isInt = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isAddr = (v: unknown): v is string => typeof v === "string" && ADDRESS_RE.test(v);
// a cache written in an older layout is dropped and read again from the chain history
const CACHE_VERSION = 2;

export function saveLogCache(storage: StorageLike, key: string, cache: CachedLogs): void {
  const s = cache.state;
  const body = {
    v: CACHE_VERSION,
    state: {
      startCursor: s.startCursor.toString(),
      tailCursor: s.tailCursor.toString(),
      windowBlocks: s.windowBlocks.toString(),
      skipped: s.skipped.map((r) => [r.from.toString(), r.to.toString()]),
    },
    vaults: cache.vaults,
    moves: cache.moves,
    prices: cache.prices,
  };
  try {
    storage.setItem(key, JSON.stringify(body));
  } catch {
    // a full or blocked storage only costs the next visit a rescan
  }
}

// Returns the cache only when every row is well formed and it starts no earlier than the index cut-off
export function loadLogCache(storage: StorageLike, key: string, minStartCursor: bigint): CachedLogs | null {
  let raw: unknown;
  try {
    const text = storage.getItem(key);
    if (!text) return null;
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  const big = (v: unknown): bigint | null => (typeof v === "string" && UINT_RE.test(v) ? BigInt(v) : null);
  const r = raw as Record<string, unknown>;
  if (!r || r.v !== CACHE_VERSION || typeof r.state !== "object" || r.state === null) return null;
  const st = r.state as Record<string, unknown>;
  const startCursor = big(st.startCursor);
  const tailCursor = big(st.tailCursor);
  const windowBlocks = big(st.windowBlocks);
  if (startCursor === null || tailCursor === null || windowBlocks === null || windowBlocks <= 0n) return null;
  if (startCursor < minStartCursor || tailCursor < startCursor) return null;
  if (!Array.isArray(st.skipped) || !Array.isArray(r.vaults) || !Array.isArray(r.moves) || !Array.isArray(r.prices)) {
    return null;
  }
  const skipped: BlockRange[] = [];
  for (const row of st.skipped) {
    const from = Array.isArray(row) ? big(row[0]) : null;
    const to = Array.isArray(row) ? big(row[1]) : null;
    if (from === null || to === null) return null;
    skipped.push({ from, to });
  }
  const vaultsOk = r.vaults.every(
    (v) => Array.isArray(v) && v.length === 3 && isAddr(v[0]) && isAddr(v[1]) && isInt(v[2]) && v[2] >= 0
  );
  const movesOk = r.moves.every(
    (m) =>
      Array.isArray(m) &&
      m.length === 6 &&
      isInt(m[0]) &&
      isAddr(m[1]) &&
      isInt(m[2]) &&
      isInt(m[3]) &&
      typeof m[4] === "string" &&
      HASH_RE.test(m[4]) &&
      isInt(m[5])
  );
  const pricesOk = r.prices.every(
    (p) => Array.isArray(p) && p.length === 4 && isInt(p[0]) && isInt(p[1]) && isNum(p[2]) && p[2] >= 0 && isInt(p[3])
  );
  if (!vaultsOk || !movesOk || !pricesOk) return null;
  // only the tail coverage is kept: a new visit starts its head at the newest blocks
  return {
    state: {
      ...createLogSyncState(startCursor, windowBlocks),
      tailCursor,
      skipped,
    },
    vaults: r.vaults as CachedLogs["vaults"],
    moves: r.moves as CachedLogs["moves"],
    prices: r.prices as CachedLogs["prices"],
  };
}
