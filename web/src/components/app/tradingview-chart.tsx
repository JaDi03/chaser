"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AreaSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  LineType,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type ISeriesPrimitive,
  type UTCTimestamp,
} from "lightweight-charts";
import { useTheme } from "@/components/theme-provider";
import type {
  LiveVaultData,
  PricePoint,
  VaultMoveRecord,
} from "@/hooks/use-chaser-data";
import {
  floorTick,
  formatPrice,
  maxUsableTick,
  minUsableTick,
  tickToPrice,
} from "@/lib/v4-math";

export type ChartSeriesMode = "candles" | "area";
export type ChartTimeframe = 60 | 300 | 900 | 3600;

interface CandleLegend {
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

interface TradingViewChartProps {
  history: PricePoint[];
  currentTick: number;
  decimals0: number;
  decimals1: number;
  sym1: string;
  tickSpacing: number;
  rangeLo: number;
  rangeHi: number;
  upTrigTick: number;
  dnTrigTick: number;
  inRange: boolean;
  movedUp: boolean;
  movedDown: boolean;
  showDepth: boolean;
  showVolume: boolean;
  showRanges: boolean;
  showRebalances: boolean;
  timeframeSec: ChartTimeframe;
  fitNonce: number;
  vaults: LiveVaultData[];
  moves: VaultMoveRecord[];
  rangeBeforeMoves: { tickLower: number; tickUpper: number } | null;
  vaultsMovedByBlock: Map<string, number>;
  rangeOpenedAt: number;
  vaultCreatedAt: number;
  hasVault: boolean;
  mode: ChartSeriesMode;
}

// 1 range moved up, -1 down, 2 both inside one grouped marker, 0 unknown
type MoveDirection = -1 | 0 | 1 | 2;

interface RebalanceInfo {
  direction: MoveDirection;
  vaults: number;
  prevLo: number | null;
  prevHi: number | null;
  newLo: number;
  newHi: number;
}

interface OverlayGeometry {
  rangeBoxes: Array<{
    key: number;
    left: number;
    width: number | null;
    top: number;
    height: number;
    active: boolean;
  }>;
  triggers: { left: number; upY: number | null; dnY: number | null } | null;
  rebalanceArrows: Array<{ key: number; x: number; y: number; direction: MoveDirection; latest: boolean }>;
  depthBars: Array<{
    key: number;
    top: number;
    height: number;
    widthPct: number;
    inFeatured: boolean;
  }>;
  plotHeight: number;
  rightAxisWidth: number;
}

function formatMarkerTime(sec: number): string {
  return new Date(sec * 1000).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function readCssVar(name: string, fallback: string): string {
  if (typeof window === "undefined") return fallback;
  const val = getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
  return val || fallback;
}

function normalizePriceSeries(
  history: PricePoint[],
  currentTick: number,
  dec0: number,
  dec1: number
): Array<{ time: UTCTimestamp; value: number; volume: number }> {
  const nowSec = Math.floor(Date.now() / 1000);
  const byTime = new Map<number, { value: number; volume: number }>();

  for (const pt of history) {
    const t = Math.max(1, Math.floor(pt.timestampSec));
    const prev = byTime.get(t);
    byTime.set(t, {
      value: tickToPrice(pt.tick, dec0, dec1),
      volume: (prev?.volume ?? 0) + (pt.volume1 ?? 0),
    });
  }

  const currentPrice = tickToPrice(currentTick, dec0, dec1);
  if (byTime.size === 0) {
    byTime.set(nowSec - 1800, { value: currentPrice, volume: 0 });
    byTime.set(nowSec, { value: currentPrice, volume: 0 });
  } else if (byTime.size === 1) {
    const onlyTime = Array.from(byTime.keys())[0];
    byTime.set(Math.max(1, onlyTime - 1800), { value: currentPrice, volume: 0 });
  } else if (!byTime.has(nowSec)) {
    byTime.set(nowSec, { value: currentPrice, volume: 0 });
  }

  return Array.from(byTime.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([t, entry]) => ({
      time: t as UTCTimestamp,
      value: entry.value,
      volume: entry.volume,
    }));
}

function buildOhlcAndVolume(
  points: Array<{ time: UTCTimestamp; value: number; volume: number }>,
  bucketSeconds: number
) {
  if (points.length === 0) {
    return {
      candles: [] as Array<{
        time: UTCTimestamp;
        open: number;
        high: number;
        low: number;
        close: number;
      }>,
      volumeBars: [] as Array<{
        time: UTCTimestamp;
        value: number;
        color: string;
      }>,
      metaByTime: new Map<number, CandleLegend>(),
    };
  }

  const buckets = new Map<
    number,
    { open: number; high: number; low: number; close: number; volume: number }
  >();

  for (const pt of points) {
    const bucket = Math.floor(Number(pt.time) / bucketSeconds) * bucketSeconds;
    const existing = buckets.get(bucket);
    if (!existing) {
      buckets.set(bucket, {
        open: pt.value,
        high: pt.value,
        low: pt.value,
        close: pt.value,
        volume: pt.volume,
      });
    } else {
      existing.high = Math.max(existing.high, pt.value);
      existing.low = Math.min(existing.low, pt.value);
      existing.close = pt.value;
      existing.volume += pt.volume;
    }
  }

  const sorted = Array.from(buckets.entries()).sort((a, b) => a[0] - b[0]);
  if (sorted.length === 1) {
    const [t, c] = sorted[0];
    sorted.unshift([
      t - bucketSeconds * 8,
      {
        open: c.open,
        high: c.open,
        low: c.open,
        close: c.open,
        volume: 0,
      },
    ]);
  }

  const candles: Array<{
    time: UTCTimestamp;
    open: number;
    high: number;
    low: number;
    close: number;
  }> = [];
  const volumeBars: Array<{
    time: UTCTimestamp;
    value: number;
    color: string;
  }> = [];
  const metaByTime = new Map<number, CandleLegend>();

  for (const [t, c] of sorted) {
    const time = t as UTCTimestamp;
    candles.push({
      time,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
    });
    volumeBars.push({
      time,
      value: c.volume,
      color:
        c.close >= c.open
          ? "rgba(52, 211, 153, 0.2)"
          : "rgba(248, 113, 113, 0.2)",
    });
    metaByTime.set(t, c);
  }

  return { candles, volumeBars, metaByTime };
}

interface SteppedSegment {
  time: UTCTimestamp;
  lo: number;
  hi: number;
  upTrig: number;
  dnTrig: number;
}

function buildSteppedTimeline({
  seriesPoints,
  moves,
  rangeBeforeMoves,
  rangeOpenedAt,
  vaultCreatedAt,
  loPrice,
  hiPrice,
  upTrigPrice,
  dnTrigPrice,
  decimals0,
  decimals1,
  timeframeSec,
}: {
  seriesPoints: Array<{ time: UTCTimestamp }>;
  moves: VaultMoveRecord[];
  rangeBeforeMoves: { tickLower: number; tickUpper: number } | null;
  rangeOpenedAt: number;
  vaultCreatedAt: number;
  loPrice: number;
  hiPrice: number;
  upTrigPrice: number;
  dnTrigPrice: number;
  decimals0: number;
  decimals1: number;
  timeframeSec: number;
}) {
  if (seriesPoints.length === 0) {
    return {
      segments: [] as SteppedSegment[],
      snappedMoves: [] as Array<{
        time: number;
        tickLower: number;
        tickUpper: number;
        blockNumber: string;
        direction: MoveDirection;
      }>,
      activeRangeStartTime: null as number | null,
    };
  }

  const firstTime = Number(seriesPoints[0].time);
  const lastTime = Number(seriesPoints[seriesPoints.length - 1].time);

  const snapToSeriesTime = (tsSec: number): number => {
    let bestTime = Number(seriesPoints[0].time);
    let bestDist = Math.abs(tsSec - bestTime);
    for (let i = 1; i < seriesPoints.length; i += 1) {
      const t = Number(seriesPoints[i].time);
      const dist = Math.abs(tsSec - t);
      if (dist < bestDist) {
        bestDist = dist;
        bestTime = t;
      }
    }
    return bestTime;
  };

  // Sort chronologically (oldest first) within scanned chart window
  const inWindowMoves = [...moves]
    .filter(
      (mv) =>
        mv.timestampSec >= firstTime - timeframeSec &&
        mv.timestampSec <= lastTime + timeframeSec
    )
    .sort((a, b) =>
      a.blockNumber === b.blockNumber
        ? a.timestampSec - b.timestampSec
        : a.blockNumber < b.blockNumber
          ? -1
          : 1
    );

  // Each move is compared with the same vault's previous range to know whether it moved up or down
  const directionOf = new Map<VaultMoveRecord, MoveDirection>();
  const singleVault = new Set(moves.map((mv) => mv.vault.toLowerCase())).size === 1;
  const prevLowerByVault = new Map<string, number>();
  for (const mv of [...moves].sort((a, b) => (a.blockNumber < b.blockNumber ? -1 : a.blockNumber > b.blockNumber ? 1 : 0))) {
    const key = mv.vault.toLowerCase();
    const prev =
      prevLowerByVault.get(key) ?? (singleVault && rangeBeforeMoves ? rangeBeforeMoves.tickLower : undefined);
    directionOf.set(mv, prev === undefined || prev === mv.tickLower ? 0 : mv.tickLower > prev ? 1 : -1);
    prevLowerByVault.set(key, mv.tickLower);
  }

  // Deduplicate moves snapping into the same candle bucket (keep latest move in that candle)
  const snappedByTime = new Map<
    number,
    { time: number; tickLower: number; tickUpper: number; blockNumber: string; direction: MoveDirection }
  >();
  for (const mv of inWindowMoves) {
    const t = snapToSeriesTime(mv.timestampSec);
    const prev = snappedByTime.get(t);
    const dir = directionOf.get(mv) ?? 0;
    snappedByTime.set(t, {
      time: t,
      tickLower: mv.tickLower,
      tickUpper: mv.tickUpper,
      blockNumber: mv.blockNumber.toString(),
      direction: prev && prev.direction !== dir ? 2 : dir,
    });
  }
  const snappedMoves = Array.from(snappedByTime.values()).sort(
    (a, b) => a.time - b.time
  );

  // The range in force when the window opens: the last move before it, else the range before every loaded move
  const earlierMoves = moves.filter((mv) => !inWindowMoves.includes(mv) && mv.timestampSec < firstTime);
  const lastEarlier = earlierMoves.reduce<VaultMoveRecord | null>(
    (best, mv) => (!best || mv.blockNumber > best.blockNumber ? mv : best),
    null
  );
  const startRange = lastEarlier ?? rangeBeforeMoves;

  const segments: SteppedSegment[] = [];
  let activeRangeStartTime: number;

  // the opening range starts when the vault was created, not before it existed
  // while the creation is not loaded yet, nothing is drawn before the first known move
  const openingStart = lastEarlier
    ? firstTime
    : vaultCreatedAt === 0
      ? Number.POSITIVE_INFINITY
      : vaultCreatedAt > firstTime
        ? snapToSeriesTime(vaultCreatedAt)
        : firstTime;
  if (startRange && snappedMoves.length > 0 && snappedMoves[0].time > openingStart) {
    const w = startRange.tickUpper - startRange.tickLower;
    segments.push({
      time: openingStart as UTCTimestamp,
      lo: tickToPrice(startRange.tickLower, decimals0, decimals1),
      hi: tickToPrice(startRange.tickUpper, decimals0, decimals1),
      upTrig: tickToPrice(startRange.tickUpper + w, decimals0, decimals1),
      dnTrig: tickToPrice(startRange.tickLower - w, decimals0, decimals1),
    });
  }

  if (snappedMoves.length > 0) {
    for (const sm of snappedMoves) {
      const w = sm.tickUpper - sm.tickLower;
      segments.push({
        time: sm.time as UTCTimestamp,
        lo: tickToPrice(sm.tickLower, decimals0, decimals1),
        hi: tickToPrice(sm.tickUpper, decimals0, decimals1),
        upTrig: tickToPrice(sm.tickUpper + w, decimals0, decimals1),
        dnTrig: tickToPrice(sm.tickLower - w, decimals0, decimals1),
      });
    }
    const lastSeg = segments[segments.length - 1];
    if (Number(lastSeg.time) < lastTime) {
      segments.push({
        time: lastTime as UTCTimestamp,
        lo: loPrice,
        hi: hiPrice,
        upTrig: upTrigPrice,
        dnTrig: dnTrigPrice,
      });
    } else {
      lastSeg.lo = loPrice;
      lastSeg.hi = hiPrice;
      lastSeg.upTrig = upTrigPrice;
      lastSeg.dnTrig = dnTrigPrice;
    }
    activeRangeStartTime = snappedMoves[snappedMoves.length - 1].time;
  } else {
    const startTime =
      rangeOpenedAt > firstTime && rangeOpenedAt <= lastTime + timeframeSec
        ? snapToSeriesTime(rangeOpenedAt)
        : rangeOpenedAt > 0
          ? firstTime
          : lastTime;
    segments.push({
      time: startTime as UTCTimestamp,
      lo: loPrice,
      hi: hiPrice,
      upTrig: upTrigPrice,
      dnTrig: dnTrigPrice,
    });
    if (lastTime > startTime) {
      segments.push({
        time: lastTime as UTCTimestamp,
        lo: loPrice,
        hi: hiPrice,
        upTrig: upTrigPrice,
        dnTrig: dnTrigPrice,
      });
    }
    activeRangeStartTime = startTime;
  }

  return { segments, snappedMoves, activeRangeStartTime };
}

export function TradingViewChart({
  history,
  currentTick,
  decimals0,
  decimals1,
  sym1,
  tickSpacing,
  rangeLo,
  rangeHi,
  upTrigTick,
  dnTrigTick,
  inRange,
  movedUp,
  movedDown,
  showDepth,
  showVolume,
  showRanges,
  showRebalances,
  timeframeSec,
  fitNonce,
  vaults,
  moves,
  rangeBeforeMoves,
  vaultsMovedByBlock,
  rangeOpenedAt,
  vaultCreatedAt,
  hasVault,
  mode,
}: TradingViewChartProps) {
  const { theme } = useTheme();
  const hostRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<"Area"> | ISeriesApi<"Candlestick"> | null>(
    null
  );
  const volumeSeriesRef = useRef<ISeriesApi<"Histogram"> | null>(null);
  const rangeHighSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const rangeLowSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const upTrigSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const dnTrigSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const metaByTimeRef = useRef<Map<number, CandleLegend>>(new Map());

  const [hoveredLegend, setHoveredLegend] = useState<CandleLegend | null>(null);
  const [hoveredRebalance, setHoveredRebalance] = useState<
    (RebalanceInfo & { time: number; left: number; close: number | null }) | null
  >(null);
  // the view is fitted once per series (chart type and timeframe), so a live update never undoes the user's zoom
  const fittedSeriesKeyRef = useRef<string | null>(null);
  const seriesTimesRef = useRef<number[]>([]);
  const rebalanceInfoRef = useRef(new Map<number, RebalanceInfo>());
  const [overlay, setOverlay] = useState<OverlayGeometry>({
    rangeBoxes: [],
    triggers: null,
    rebalanceArrows: [],
    depthBars: [],
    plotHeight: 0,
    rightAxisWidth: 72,
  });

  const loPrice = tickToPrice(rangeLo, decimals0, decimals1);
  const hiPrice = tickToPrice(rangeHi, decimals0, decimals1);
  const upTrigPrice = tickToPrice(upTrigTick, decimals0, decimals1);
  const dnTrigPrice = tickToPrice(dnTrigTick, decimals0, decimals1);

  const rawPoints = useMemo(
    () => normalizePriceSeries(history, currentTick, decimals0, decimals1),
    [currentTick, decimals0, decimals1, history]
  );

  const areaPoints = useMemo(
    () => rawPoints.map((pt) => ({ time: pt.time, value: pt.value })),
    [rawPoints]
  );

  const {
    candles: candlePoints,
    volumeBars: candleVolumeBars,
    metaByTime,
  } = useMemo(
    () => buildOhlcAndVolume(rawPoints, timeframeSec),
    [rawPoints, timeframeSec]
  );

  const activeVolumeBars = useMemo(() => {
    if (mode === "candles") return candleVolumeBars;
    return rawPoints.map((pt, idx) => {
      const prev = idx > 0 ? rawPoints[idx - 1].value : pt.value;
      return {
        time: pt.time,
        value: pt.volume,
        color:
          pt.value >= prev
            ? "rgba(52, 211, 153, 0.2)"
            : "rgba(248, 113, 113, 0.2)",
      };
    });
  }, [candleVolumeBars, mode, rawPoints]);

  const effectiveMetaMap = useMemo(() => {
    if (mode === "candles") return metaByTime;
    const m = new Map<number, CandleLegend>();
    for (const pt of rawPoints) {
      m.set(Number(pt.time), {
        open: pt.value,
        high: pt.value,
        low: pt.value,
        close: pt.value,
        volume: pt.volume,
      });
    }
    return m;
  }, [metaByTime, mode, rawPoints]);

  useEffect(() => {
    metaByTimeRef.current = effectiveMetaMap;
  }, [effectiveMetaMap]);

  // Real on-chain liquidity bins across active vaults for Orca-style depth overlay
  const rawDepthBins = useMemo(() => {
    if (!showDepth) return [];
    const activeOpen = vaults.filter((v) => !v.closed && v.liquidity > 0n);
    const spacing = Math.max(tickSpacing, 60);
    const minT = Math.max(
      minUsableTick(spacing),
      floorTick(Math.min(dnTrigTick, currentTick) - spacing * 6, spacing)
    );
    const maxT = Math.min(
      maxUsableTick(spacing),
      floorTick(Math.max(upTrigTick, currentTick) + spacing * 6, spacing)
    );
    const step = Math.max(
      spacing,
      Math.ceil((maxT - minT) / 40 / spacing) * spacing
    );
    const bins: Array<{
      t0: number;
      t1: number;
      p0: number;
      p1: number;
      liq: number;
      inFeatured: boolean;
    }> = [];
    let maxLiq = 1;
    for (let t = minT; t <= maxT && bins.length < 48; t += step) {
      let total = 0;
      for (const v of activeOpen) {
        if (t >= v.tickLower && t < v.tickUpper) {
          total += Number(v.liquidity / 10n ** 15n);
        }
      }
      if (total > maxLiq) maxLiq = total;
      bins.push({
        t0: t,
        t1: t + step,
        p0: tickToPrice(t, decimals0, decimals1),
        p1: tickToPrice(t + step, decimals0, decimals1),
        liq: total,
        inFeatured: t >= rangeLo && t < rangeHi,
      });
    }
    return bins.map((b) => ({
      ...b,
      ratio: b.liq > 0 ? Math.max(0.06, b.liq / maxLiq) : 0,
    }));
  }, [
    currentTick,
    decimals0,
    decimals1,
    dnTrigTick,
    rangeHi,
    rangeLo,
    showDepth,
    tickSpacing,
    upTrigTick,
    vaults,
  ]);

  // Create and recreate TradingView chart cleanly when series mode changes
  useEffect(() => {
    const container = hostRef.current;
    if (!container) return;

    const bg = readCssVar("--chart-bg", "#121010");
    const textCol = readCssVar("--faint", "#c1b7aa");
    const gridCol = readCssVar("--chart-grid", "rgba(246, 236, 220, 0.08)");
    const borderCol = readCssVar("--border-soft", "rgba(246, 236, 220, 0.095)");
    const accent = readCssVar("--accent", "#5eead4");
    const ok = readCssVar("--ok", "#34d399");
    const neg = readCssVar("--neg", "#f87171");
    const priceLine = readCssVar("--price-line", "#f6f3ec");

    const chart = createChart(container, {
      width: Math.max(container.clientWidth, 300),
      height: Math.max(container.clientHeight, 320),
      layout: {
        background: { type: ColorType.Solid, color: bg },
        textColor: textCol,
        fontFamily:
          'var(--font-geist-mono), ui-monospace, "Cascadia Mono", monospace',
        fontSize: 12,
        attributionLogo: true,
      },
      grid: {
        vertLines: { visible: false },
        horzLines: { color: gridCol },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: borderCol,
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: readCssVar("--elev", "#302b25"),
        },
        horzLine: {
          color: borderCol,
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: readCssVar("--elev", "#302b25"),
        },
      },
      rightPriceScale: {
        borderColor: borderCol,
        scaleMargins: { top: 0.14, bottom: 0.24 },
        autoScale: true,
      },
      timeScale: {
        borderColor: borderCol,
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 6,
      },
      localization: {
        priceFormatter: (p: number) =>
          p >= 100 ? p.toFixed(2) : p >= 10 ? p.toFixed(3) : p.toFixed(4),
      },
    });

    let series: ISeriesApi<"Area"> | ISeriesApi<"Candlestick">;
    if (mode === "candles") {
      series = chart.addSeries(CandlestickSeries, {
        upColor: ok,
        downColor: neg,
        borderUpColor: ok,
        borderDownColor: neg,
        wickUpColor: ok,
        wickDownColor: neg,
        priceFormat: { type: "price", precision: 4, minMove: 0.0001 },
      });
    } else {
      series = chart.addSeries(AreaSeries, {
        lineColor: priceLine,
        topColor: readCssVar("--range-fill-top", "rgba(86, 194, 245, 0.18)"),
        bottomColor: "rgba(0, 0, 0, 0)",
        lineWidth: 2,
        crosshairMarkerRadius: 4,
        crosshairMarkerBackgroundColor: accent,
        priceFormat: { type: "price", precision: 4, minMove: 0.0001 },
      });
    }

    const volumeSeries = chart.addSeries(HistogramSeries, {
      priceFormat: { type: "volume" },
      priceScaleId: "",
    });
    chart.priceScale("").applyOptions({
      scaleMargins: { top: 0.8, bottom: 0 },
    });

    const stepLineBase = {
      lineType: LineType.WithSteps,
      priceLineVisible: false,
      lastValueVisible: true,
      crosshairMarkerVisible: false,
    } as const;

    // The range reads as a shaded band in the overlay; these series keep only their axis labels
    const rangeHighSeries = chart.addSeries(LineSeries, {
      ...stepLineBase,
      color: readCssVar("--range-edge", "#56c2f5"),
      lineVisible: false,
      title: "",
    });
    const rangeLowSeries = chart.addSeries(LineSeries, {
      ...stepLineBase,
      color: readCssVar("--range-edge", "#56c2f5"),
      lineVisible: false,
      title: "",
    });
    const upTrigSeries = chart.addSeries(LineSeries, {
      ...stepLineBase,
      color: readCssVar("--warn", "#fbbf24"),
      lineVisible: false,
      title: "",
    });
    const dnTrigSeries = chart.addSeries(LineSeries, {
      ...stepLineBase,
      color: readCssVar("--warn", "#fbbf24"),
      lineVisible: false,
      title: "",
    });

    chart.subscribeCrosshairMove((param) => {
      if (!param.time || typeof param.time !== "number") {
        setHoveredLegend(null);
        setHoveredRebalance(null);
        return;
      }
      const meta = metaByTimeRef.current.get(param.time) ?? null;
      setHoveredLegend(meta);
      const info = rebalanceInfoRef.current.get(param.time);
      if (!info || !param.point) {
        setHoveredRebalance(null);
        return;
      }
      const width = container.clientWidth;
      const left = param.point.x + 252 > width ? Math.max(0, param.point.x - 252) : param.point.x + 12;
      setHoveredRebalance({ ...info, time: param.time, left, close: meta?.close ?? null });
    });

    chartRef.current = chart;
    seriesRef.current = series;
    volumeSeriesRef.current = volumeSeries;
    rangeHighSeriesRef.current = rangeHighSeries;
    rangeLowSeriesRef.current = rangeLowSeries;
    upTrigSeriesRef.current = upTrigSeries;
    dnTrigSeriesRef.current = dnTrigSeries;

    const resizeObserver = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect) return;
      chart.applyOptions({
        width: Math.max(Math.floor(rect.width), 280),
        height: Math.max(Math.floor(rect.height), 300),
      });
    });
    resizeObserver.observe(container);

    return () => {
      resizeObserver.disconnect();
      rangeHighSeriesRef.current = null;
      rangeLowSeriesRef.current = null;
      upTrigSeriesRef.current = null;
      dnTrigSeriesRef.current = null;
      volumeSeriesRef.current = null;
      seriesRef.current = null;
      chartRef.current = null;
      chart.remove();
    };
  }, [mode]);

  // Explicit fit-content trigger from toolbar button
  useEffect(() => {
    if (fitNonce > 0) {
      chartRef.current?.timeScale().fitContent();
    }
  }, [fitNonce]);

  // Sync volume histogram visibility and price scale bottom margin
  useEffect(() => {
    const chart = chartRef.current;
    const volSeries = volumeSeriesRef.current;
    if (!chart || !volSeries) return;
    volSeries.applyOptions({ visible: showVolume });
    chart.priceScale("right").applyOptions({
      scaleMargins: { top: 0.14, bottom: showVolume ? 0.24 : 0.14 },
    });
  }, [mode, showVolume]);

  // Sync mineral dark/light theme colors without destroying zoom state
  useEffect(() => {
    const chart = chartRef.current;
    const series = seriesRef.current;
    if (!chart || !series) return;

    const bg = readCssVar("--chart-bg", "#121010");
    const textCol = readCssVar("--faint", "#c1b7aa");
    const gridCol = readCssVar("--chart-grid", "rgba(246, 236, 220, 0.08)");
    const borderCol = readCssVar("--border-soft", "rgba(246, 236, 220, 0.095)");
    const elev = readCssVar("--elev", "#302b25");

    chart.applyOptions({
      layout: {
        background: { type: ColorType.Solid, color: bg },
        textColor: textCol,
      },
      grid: {
        vertLines: { visible: false },
        horzLines: { color: gridCol },
      },
      crosshair: {
        vertLine: { color: borderCol, labelBackgroundColor: elev },
        horzLine: { color: borderCol, labelBackgroundColor: elev },
      },
      rightPriceScale: { borderColor: borderCol },
      timeScale: { borderColor: borderCol },
    });

    if (mode === "area") {
      (series as ISeriesApi<"Area">).applyOptions({
        lineColor: readCssVar("--price-line", "#f6f3ec"),
        topColor: readCssVar("--range-fill-top", "rgba(86, 194, 245, 0.18)"),
        crosshairMarkerBackgroundColor: readCssVar("--accent", "#5eead4"),
      });
    } else {
      const ok = readCssVar("--ok", "#34d399");
      const neg = readCssVar("--neg", "#f87171");
      (series as ISeriesApi<"Candlestick">).applyOptions({
        upColor: ok,
        downColor: neg,
        borderUpColor: ok,
        borderDownColor: neg,
        wickUpColor: ok,
        wickDownColor: neg,
      });
    }
  }, [mode, theme]);

  const hasHistory = history.length > 0;

  // Sync live series data, Range High/Low & Trigger price lines, and overlay coordinates
  useEffect(() => {
    const chart = chartRef.current;
    const series = seriesRef.current;
    const container = hostRef.current;
    if (!chart || !series || !container) return;

    const seriesPoints = mode === "candles" ? candlePoints : areaPoints;
    const seriesKey = `${mode}-${timeframeSec}`;

    // The chart keeps its view by bar index, so bars added in the middle (older blocks filled in) would shift it.
    // The view is re-anchored on the bar at its right edge; a view resting on the newest bar keeps following new bars.
    const timeScale = chart.timeScale();
    const keepView = fittedSeriesKeyRef.current === seriesKey;
    const prevLogical = keepView ? timeScale.getVisibleLogicalRange() : null;
    const prevTimes = seriesTimesRef.current;
    const prevLastIndex = prevTimes.length - 1;

    if (mode === "candles") {
      (series as ISeriesApi<"Candlestick">).setData(candlePoints);
    } else {
      (series as ISeriesApi<"Area">).setData(areaPoints);
    }
    volumeSeriesRef.current?.setData(activeVolumeBars);
    const newTimes = seriesPoints.map((pt) => Number(pt.time));
    seriesTimesRef.current = newTimes;

    if (prevLogical && prevLastIndex >= 0 && newTimes.length > 0) {
      let shift: number;
      if (prevLogical.to >= prevLastIndex) {
        shift = newTimes.length - 1 - prevLastIndex;
      } else {
        const oldIndex = Math.max(0, Math.floor(prevLogical.to));
        const anchorTime = prevTimes[oldIndex];
        let newIndex = 0;
        while (newIndex + 1 < newTimes.length && newTimes[newIndex + 1] <= anchorTime) newIndex += 1;
        shift = newIndex - oldIndex;
      }
      if (shift !== 0) {
        timeScale.setVisibleLogicalRange({ from: prevLogical.from + shift, to: prevLogical.to + shift });
      }
    }

    const rangeCol = inRange
      ? readCssVar("--range-edge", "#56c2f5")
      : readCssVar("--muted", "#dad2c4");
    const warnCol = readCssVar("--warn", "#fbbf24");

    // Build the stepped range/trigger timeline and the rebalance markers
    const { segments, snappedMoves, activeRangeStartTime } =
      buildSteppedTimeline({
        seriesPoints,
        moves,
        rangeBeforeMoves,
        rangeOpenedAt,
        vaultCreatedAt,
        loPrice,
        hiPrice,
        upTrigPrice,
        dnTrigPrice,
        decimals0,
        decimals1,
        timeframeSec,
      });

    rangeHighSeriesRef.current?.applyOptions({ color: rangeCol });
    rangeLowSeriesRef.current?.applyOptions({ color: rangeCol });
    // without a vault of the visitor there is no range, so its axis labels stay hidden
    const rangeLabels = showRanges && hasVault;
    upTrigSeriesRef.current?.applyOptions({ color: warnCol, lastValueVisible: rangeLabels });
    dnTrigSeriesRef.current?.applyOptions({ color: warnCol, lastValueVisible: rangeLabels });
    rangeHighSeriesRef.current?.applyOptions({ lastValueVisible: rangeLabels });
    rangeLowSeriesRef.current?.applyOptions({ lastValueVisible: rangeLabels });

    // Each rebalance sits by its candle: an up arrow under it when the range moved up, a down arrow above it when down
    const info = new Map<number, RebalanceInfo>();
    const barExtent = new Map<number, { high: number; low: number }>();
    for (const pt of seriesPoints) {
      const extent = "high" in pt ? { high: pt.high, low: pt.low } : { high: pt.value, low: pt.value };
      barExtent.set(Number(pt.time), extent);
    }
    snappedMoves.forEach((sm) => {
      const segIdx = segments.findIndex((seg) => Number(seg.time) === sm.time);
      const prevSeg = segIdx > 0 ? segments[segIdx - 1] : null;
      info.set(sm.time, {
        direction: sm.direction,
        vaults: vaultsMovedByBlock.get(sm.blockNumber) ?? 1,
        prevLo: prevSeg ? prevSeg.lo : null,
        prevHi: prevSeg ? prevSeg.hi : null,
        newLo: tickToPrice(sm.tickLower, decimals0, decimals1),
        newHi: tickToPrice(sm.tickUpper, decimals0, decimals1),
      });
    });
    rebalanceInfoRef.current = showRebalances ? info : new Map();

    // hidden series still count for the price scale, so without a vault they carry no data at all
    const rangeSegments = hasVault ? segments : [];
    rangeHighSeriesRef.current?.setData(
      rangeSegments.map((s) => ({ time: s.time, value: s.hi }))
    );
    rangeLowSeriesRef.current?.setData(
      rangeSegments.map((s) => ({ time: s.time, value: s.lo }))
    );
    upTrigSeriesRef.current?.setData(
      rangeSegments.map((s) => ({ time: s.time, value: s.upTrig }))
    );
    dnTrigSeriesRef.current?.setData(
      rangeSegments.map((s) => ({ time: s.time, value: s.dnTrig }))
    );

    // Include trigger bounds in autoscale so Range & Trigger lines are always framed cleanly
    series.applyOptions({
      autoscaleInfoProvider: (original: () => { priceRange: { minValue: number; maxValue: number } } | null) => {
        const res = original();
        if (!hasVault) return res;
        const minV = Math.min(res?.priceRange.minValue ?? dnTrigPrice, dnTrigPrice, loPrice);
        const maxV = Math.max(res?.priceRange.maxValue ?? upTrigPrice, upTrigPrice, hiPrice);
        const pad = Math.max((maxV - minV) * 0.08, 0.005);
        return {
          priceRange: {
            minValue: Math.max(0.0001, minV - pad),
            maxValue: maxV + pad,
          },
        };
      },
    });

    // the placeholder drawn before any history loads never counts as the first fit
    if (hasHistory && fittedSeriesKeyRef.current !== seriesKey) {
      chart.timeScale().fitContent();
      fittedSeriesKeyRef.current = seriesKey;
    }

    const syncOverlay = () => {
      const plotHeight = Math.max(container.clientHeight - 28, 0);
      const rightAxisWidth = Math.max(
        Math.round(chart.priceScale("right").width()),
        64
      );
      const timeScale = chart.timeScale();
      const xOf = (t: number) => timeScale.timeToCoordinate(t as UTCTimestamp);
      const bandY = (hi: number, lo: number) => {
        const yHi = series.priceToCoordinate(hi);
        const yLo = series.priceToCoordinate(lo);
        if (yHi === null || yLo === null) return null;
        const top = Math.max(0, Math.min(yHi, yLo));
        const bottom = Math.min(plotHeight, Math.max(yHi, yLo));
        return bottom > top ? { top, height: bottom - top } : null;
      };

      // each past range spans from its rebalance candle to the next one; the current one runs to the axis
      const rangeBoxes: OverlayGeometry["rangeBoxes"] = [];
      if (hasVault) {
        segments.forEach((seg, i) => {
          const next = segments[i + 1];
          if (!next || activeRangeStartTime === null) return;
          if (Number(seg.time) >= activeRangeStartTime) return;
          const x0 = xOf(Number(seg.time));
          const x1 = xOf(Number(next.time));
          const y = bandY(seg.hi, seg.lo);
          if (x0 === null || x1 === null || y === null || x1 <= x0) return;
          rangeBoxes.push({ key: Number(seg.time), left: x0, width: x1 - x0, ...y, active: false });
        });
      }
      const activeX =
        activeRangeStartTime !== null ? xOf(activeRangeStartTime) : 0;
      const activeY = hasVault ? bandY(hiPrice, loPrice) : null;
      if (activeY !== null) {
        rangeBoxes.push({
          key: -1,
          left: activeX !== null ? Math.max(0, Math.round(activeX)) : 0,
          width: null,
          ...activeY,
          active: true,
        });
      }

      const yIn = (price: number) => {
        const y = series.priceToCoordinate(price);
        return y === null || y < 0 || y > plotHeight ? null : y;
      };
      const triggers: OverlayGeometry["triggers"] =
        hasVault && (activeY !== null || activeRangeStartTime !== null)
          ? {
              left: activeX !== null ? Math.max(0, Math.round(activeX)) : 0,
              upY: yIn(upTrigPrice),
              dnY: yIn(dnTrigPrice),
            }
          : null;

      const depthBars: OverlayGeometry["depthBars"] = [];
      if (showDepth) {
        for (const b of rawDepthBins) {
          if (b.ratio <= 0) continue;
          const y1 = series.priceToCoordinate(b.p1);
          const y2 = series.priceToCoordinate(b.p0);
          if (y1 === null || y2 === null) continue;
          const top = Math.max(0, Math.min(y1, y2));
          const bot = Math.min(plotHeight, Math.max(y1, y2));
          if (bot <= top) continue;
          depthBars.push({
            key: b.t0,
            top,
            height: Math.max(1.5, bot - top - 1),
            widthPct: b.ratio * 100,
            inFeatured: b.inFeatured,
          });
        }
      }

      // arrows keep a small gap from the wick so they read as their own mark
      const ARROW_GAP_PX = 8;
      const ARROW_SIZE_PX = 9;
      const rebalanceArrows: OverlayGeometry["rebalanceArrows"] = [];
      if (showRebalances) {
        snappedMoves.forEach((sm, idx) => {
          const x = xOf(sm.time);
          const extent = barExtent.get(sm.time);
          if (x === null || !extent) return;
          const above = sm.direction === -1;
          const edge = series.priceToCoordinate(above ? extent.high : extent.low);
          if (edge === null) return;
          const y = above ? edge - ARROW_GAP_PX - ARROW_SIZE_PX : edge + ARROW_GAP_PX;
          if (y < 0 || y > plotHeight - ARROW_SIZE_PX) return;
          rebalanceArrows.push({
            key: sm.time,
            x: Math.round(x),
            y: Math.round(y),
            direction: sm.direction,
            latest: idx === snappedMoves.length - 1,
          });
        });
      }

      const next = {
        rangeBoxes,
        triggers,
        rebalanceArrows,
        depthBars,
        plotHeight,
        rightAxisWidth,
      };
      const signature = JSON.stringify(next);
      if (signature === lastSignature) return;
      lastSignature = signature;
      setOverlay(next);
    };

    let lastSignature = "";
    let frame = 0;
    const scheduleSync = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        syncOverlay();
      });
    };
    // The chart calls this on every viewport change, including a stretched or dragged price axis
    const viewportWatcher: ISeriesPrimitive = { updateAllViews: scheduleSync };
    series.attachPrimitive(viewportWatcher);
    scheduleSync();
    chart.timeScale().subscribeVisibleLogicalRangeChange(scheduleSync);
    const resizeObs = new ResizeObserver(scheduleSync);
    resizeObs.observe(container);

    return () => {
      window.cancelAnimationFrame(frame);
      resizeObs.disconnect();
      // a removed chart already dropped these, and touching it would schedule a redraw of a disposed canvas
      if (chartRef.current === chart) {
        series.detachPrimitive(viewportWatcher);
        chart.timeScale().unsubscribeVisibleLogicalRangeChange(scheduleSync);
      }
    };
  }, [
    activeVolumeBars,
    areaPoints,
    candlePoints,
    decimals0,
    decimals1,
    dnTrigPrice,
    hasHistory,
    hasVault,
    hiPrice,
    inRange,
    loPrice,
    mode,
    movedDown,
    movedUp,
    moves,
    rangeBeforeMoves,
    rangeOpenedAt,
    rawDepthBins,
    showDepth,
    showRanges,
    showRebalances,
    theme,
    timeframeSec,
    upTrigPrice,
    vaultCreatedAt,
    vaultsMovedByBlock,
  ]);

  const latestLegend = useMemo<CandleLegend | null>(() => {
    if (mode === "candles") {
      const last = candlePoints[candlePoints.length - 1];
      if (!last) return null;
      return (
        metaByTime.get(Number(last.time)) ?? {
          open: last.open,
          high: last.high,
          low: last.low,
          close: last.close,
          volume: 0,
        }
      );
    }
    const lastPt = rawPoints[rawPoints.length - 1];
    if (!lastPt) return null;
    return {
      open: lastPt.value,
      high: lastPt.value,
      low: lastPt.value,
      close: lastPt.value,
      volume: lastPt.volume,
    };
  }, [candlePoints, metaByTime, mode, rawPoints]);

  const activeLegend = hoveredLegend ?? latestLegend;
  const legendChange =
    activeLegend && activeLegend.open > 0
      ? activeLegend.close - activeLegend.open
      : 0;
  const legendChangePct =
    activeLegend && activeLegend.open > 0
      ? (legendChange / activeLegend.open) * 100
      : 0;
  const legendUp = legendChange >= 0;

  return (
    <div className="relative w-full h-full min-h-[300px]">
      {/* TradingView Lightweight Charts Canvas */}
      <div ref={hostRef} className="w-full h-full" />

      {/* Live OHLC + Quote Volume Crosshair Legend */}
      {activeLegend && (
        <div
          className="pointer-events-none absolute top-2 left-3 z-20 flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-xs leading-tight"
          style={{ color: "var(--muted)" }}
        >
          <span>
            O{" "}
            <strong style={{ color: "var(--ink)" }}>
              {formatPrice(activeLegend.open)}
            </strong>
          </span>
          <span>
            H{" "}
            <strong style={{ color: "var(--ink)" }}>
              {formatPrice(activeLegend.high)}
            </strong>
          </span>
          <span>
            L{" "}
            <strong style={{ color: "var(--ink)" }}>
              {formatPrice(activeLegend.low)}
            </strong>
          </span>
          <span>
            C{" "}
            <strong style={{ color: "var(--ink)" }}>
              {formatPrice(activeLegend.close)}
            </strong>
          </span>
          <span style={{ color: legendUp ? "var(--ok)" : "var(--neg)" }}>
            {legendUp ? "+" : ""}
            {legendChange.toFixed(4)} ({legendUp ? "+" : ""}
            {legendChangePct.toFixed(2)}%)
          </span>
          {showVolume && (
            <span>
              Vol{" "}
              <strong style={{ color: "var(--ink)" }}>
                {activeLegend.volume.toLocaleString("en-US", {
                  maximumFractionDigits: 1,
                })}
              </strong>{" "}
              {sym1}
            </span>
          )}
        </div>
      )}

      {hoveredRebalance && (
        <div
          role="status"
          className="pointer-events-none absolute top-10 z-30 w-60 rounded-md px-2.5 py-2 font-mono text-xs leading-relaxed"
          style={{
            left: `${hoveredRebalance.left}px`,
            backgroundColor: "var(--elev)",
            border: "1px solid var(--border)",
            color: "var(--muted)",
          }}
        >
          <div className="font-semibold" style={{ color: "var(--ink)" }}>
            {hoveredRebalance.direction === 1
              ? "Rebalance ▲ range moved up"
              : hoveredRebalance.direction === -1
                ? "Rebalance ▼ range moved down"
                : "Rebalance: range moved"}
          </div>
          <div>{formatMarkerTime(hoveredRebalance.time)}</div>
          {hoveredRebalance.vaults > 1 && <div>{hoveredRebalance.vaults} vaults moved</div>}
          {hoveredRebalance.close !== null && <div>Price {formatPrice(hoveredRebalance.close)}</div>}
          {hoveredRebalance.prevLo !== null && hoveredRebalance.prevHi !== null && (
            <div>
              Previous {formatPrice(hoveredRebalance.prevLo)} - {formatPrice(hoveredRebalance.prevHi)}
            </div>
          )}
          <div>
            New {formatPrice(hoveredRebalance.newLo)} - {formatPrice(hoveredRebalance.newHi)}
          </div>
        </div>
      )}

      {/* Synchronized Earning Range Band & Orca-Style Liquidity Depth Overlay */}
      <div
        className="pointer-events-none absolute inset-y-0 left-0 z-10 overflow-hidden"
        style={{
          right: `${overlay.rightAxisWidth}px`,
          height: overlay.plotHeight > 0 ? `${overlay.plotHeight}px` : "100%",
        }}
      >
        {showRanges && overlay.rangeBoxes.map((box) => (
          <div
            key={box.key}
            className={box.width === null ? "absolute right-0" : "absolute"}
            style={{
              left: `${box.left}px`,
              width: box.width === null ? undefined : `${box.width}px`,
              top: `${box.top}px`,
              height: `${box.height}px`,
              background: !box.active
                ? "var(--band-past-fill)"
                : inRange
                  ? "linear-gradient(180deg, var(--band-in-top), var(--band-in-bot))"
                  : "var(--band-out-fill)",
              borderTop: box.active && inRange ? "2px solid var(--range-edge)" : undefined,
              borderBottom: box.active && inRange ? "2px solid var(--range-edge)" : undefined,
            }}
          />
        ))}

        {overlay.rebalanceArrows.map((arrow) => (
          <svg
            key={arrow.key}
            className="absolute -translate-x-1/2"
            style={{ left: `${arrow.x}px`, top: `${arrow.y}px` }}
            width="10"
            height="9"
            viewBox="0 0 10 9"
            aria-hidden="true"
          >
            {arrow.direction === 1 ? (
              <path d="M5 0 L10 9 L0 9 Z" fill={arrow.latest ? "var(--accent)" : "var(--faint)"} />
            ) : arrow.direction === -1 ? (
              <path d="M0 0 L10 0 L5 9 Z" fill={arrow.latest ? "var(--accent)" : "var(--faint)"} />
            ) : (
              <circle cx="5" cy="4.5" r="3.5" fill={arrow.latest ? "var(--accent)" : "var(--faint)"} />
            )}
          </svg>
        ))}

        {showRanges && overlay.triggers &&
          [
            { key: "up", y: overlay.triggers.upY, hit: movedUp },
            { key: "dn", y: overlay.triggers.dnY, hit: movedDown },
          ].map((t) =>
            t.y === null ? null : (
              <div
                key={t.key}
                className="absolute right-0"
                style={{
                  left: `${overlay.triggers?.left ?? 0}px`,
                  top: `${t.y}px`,
                  borderTop: `${t.hit ? "2px solid" : "1px dashed"} var(--warn)`,
                }}
              />
            )
          )}

        {showDepth && (
          <div className="absolute inset-y-0 right-0 w-24 sm:w-32">
            {overlay.depthBars.map((bar) => (
              <div
                key={bar.key}
                className="absolute right-0"
                style={{
                  top: `${bar.top}px`,
                  height: `${bar.height}px`,
                  width: `${bar.widthPct}%`,
                  backgroundColor: bar.inFeatured
                    ? "var(--depth-bar-in)"
                    : "var(--depth-bar)",
                }}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
