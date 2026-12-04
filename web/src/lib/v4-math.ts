export const Q96 = 1n << 96n;
export const Q128 = 1n << 128n;
export const MAX_UINT128 = (1n << 128n) - 1n;
export const MAX_UINT256 = (1n << 256n) - 1n;
export const MIN_TICK = -887272;
export const MAX_TICK = 887272;
export const MIN_SQRT_PRICE = 4295128739n;
export const MAX_SQRT_PRICE = 1461446703485210103287273052203988822378723970342n;

const TICK_MULTIPLIERS: ReadonlyArray<[number, bigint]> = [
  [0x2, 0xfff97272373d413259a46990580e213an],
  [0x4, 0xfff2e50f5f656932ef12357cf3c7fdccn],
  [0x8, 0xffe5caca7e10e4e61c3624eaa0941cd0n],
  [0x10, 0xffcb9843d60f6159c9db58835c926644n],
  [0x20, 0xff973b41fa98c081472e6896dfb254c0n],
  [0x40, 0xff2ea16466c96a3843ec78b326b52861n],
  [0x80, 0xfe5dee046a99a2a811c461f1969c3053n],
  [0x100, 0xfcbe86c7900a88aedcffc83b479aa3a4n],
  [0x200, 0xf987a7253ac413176f2b074cf7815e54n],
  [0x400, 0xf3392b0822b70005940c7a398e4b70f3n],
  [0x800, 0xe7159475a2c29b7443b29c7fa6e889d9n],
  [0x1000, 0xd097f3bdfd2022b8845ad8f792aa5825n],
  [0x2000, 0xa9f746462d870fdf8a65dc1f90e061e5n],
  [0x4000, 0x70d869a156d2a1b890bb3df62baf32f7n],
  [0x8000, 0x31be135f97d08fd981231505542fcfa6n],
  [0x10000, 0x9aa508b5b7a84e1c677de54f3e99bc9n],
  [0x20000, 0x5d6af8dedb81196699c329225ee604n],
  [0x40000, 0x2216e584f5fa1ea926041bedfe98n],
  [0x80000, 0x48a170391f7dc42444e8fa2n],
];

const UINT32_MAX = (1n << 32n) - 1n;

export function minUsableTick(tickSpacing: number): number {
  return Math.trunc(MIN_TICK / tickSpacing) * tickSpacing;
}

export function maxUsableTick(tickSpacing: number): number {
  return Math.trunc(MAX_TICK / tickSpacing) * tickSpacing;
}

export function floorTick(tick: number, tickSpacing: number): number {
  let compressed = Math.trunc(tick / tickSpacing);
  if (tick < 0 && tick % tickSpacing !== 0) {
    compressed -= 1;
  }
  return compressed * tickSpacing;
}

export function getSqrtPriceAtTick(tick: number): bigint {
  if (!Number.isInteger(tick) || tick < MIN_TICK || tick > MAX_TICK) {
    throw new Error(`Tick out of range: ${tick}`);
  }
  const absTick = Math.abs(tick);
  let price =
    (absTick & 0x1) !== 0
      ? 0xfffcb933bd6fad37aa2d162d1a594001n
      : 0x100000000000000000000000000000000n;

  for (const [mask, multiplier] of TICK_MULTIPLIERS) {
    if ((absTick & mask) !== 0) {
      price = (price * multiplier) >> 128n;
    }
  }

  if (tick > 0) {
    price = MAX_UINT256 / price;
  }

  return (price + UINT32_MAX) >> 32n;
}

export function getLiquidityForAmount0(
  sqrtPriceAX96: bigint,
  sqrtPriceBX96: bigint,
  amount0: bigint
): bigint {
  const [sa, sb] =
    sqrtPriceAX96 <= sqrtPriceBX96
      ? [sqrtPriceAX96, sqrtPriceBX96]
      : [sqrtPriceBX96, sqrtPriceAX96];
  if (sb <= sa || amount0 <= 0n) return 0n;
  const intermediate = (sa * sb) / Q96;
  return (amount0 * intermediate) / (sb - sa);
}

export function getLiquidityForAmount1(
  sqrtPriceAX96: bigint,
  sqrtPriceBX96: bigint,
  amount1: bigint
): bigint {
  const [sa, sb] =
    sqrtPriceAX96 <= sqrtPriceBX96
      ? [sqrtPriceAX96, sqrtPriceBX96]
      : [sqrtPriceBX96, sqrtPriceAX96];
  if (sb <= sa || amount1 <= 0n) return 0n;
  return (amount1 * Q96) / (sb - sa);
}

export function getLiquidityForAmounts(
  sqrtPriceX96: bigint,
  sqrtPriceAX96: bigint,
  sqrtPriceBX96: bigint,
  amount0: bigint,
  amount1: bigint
): bigint {
  const [sa, sb] =
    sqrtPriceAX96 <= sqrtPriceBX96
      ? [sqrtPriceAX96, sqrtPriceBX96]
      : [sqrtPriceBX96, sqrtPriceAX96];

  if (sqrtPriceX96 <= sa) {
    return getLiquidityForAmount0(sa, sb, amount0);
  }
  if (sqrtPriceX96 < sb) {
    const l0 = getLiquidityForAmount0(sqrtPriceX96, sb, amount0);
    const l1 = getLiquidityForAmount1(sa, sqrtPriceX96, amount1);
    return l0 < l1 ? l0 : l1;
  }
  return getLiquidityForAmount1(sa, sb, amount1);
}

export function getAmount0ForLiquidity(
  sqrtPriceAX96: bigint,
  sqrtPriceBX96: bigint,
  liquidity: bigint
): bigint {
  const [sa, sb] =
    sqrtPriceAX96 <= sqrtPriceBX96
      ? [sqrtPriceAX96, sqrtPriceBX96]
      : [sqrtPriceBX96, sqrtPriceAX96];
  if (sa <= 0n || sb <= sa || liquidity <= 0n) return 0n;
  return ((liquidity << 96n) * (sb - sa)) / sb / sa;
}

export function getAmount1ForLiquidity(
  sqrtPriceAX96: bigint,
  sqrtPriceBX96: bigint,
  liquidity: bigint
): bigint {
  const [sa, sb] =
    sqrtPriceAX96 <= sqrtPriceBX96
      ? [sqrtPriceAX96, sqrtPriceBX96]
      : [sqrtPriceBX96, sqrtPriceAX96];
  if (sb <= sa || liquidity <= 0n) return 0n;
  return (liquidity * (sb - sa)) / Q96;
}

export function getAmountsForLiquidity(
  sqrtPriceX96: bigint,
  sqrtPriceAX96: bigint,
  sqrtPriceBX96: bigint,
  liquidity: bigint
): { amount0: bigint; amount1: bigint } {
  const [sa, sb] =
    sqrtPriceAX96 <= sqrtPriceBX96
      ? [sqrtPriceAX96, sqrtPriceBX96]
      : [sqrtPriceBX96, sqrtPriceAX96];

  if (sqrtPriceX96 <= sa) {
    return {
      amount0: getAmount0ForLiquidity(sa, sb, liquidity),
      amount1: 0n,
    };
  }
  if (sqrtPriceX96 < sb) {
    return {
      amount0: getAmount0ForLiquidity(sqrtPriceX96, sb, liquidity),
      amount1: getAmount1ForLiquidity(sa, sqrtPriceX96, liquidity),
    };
  }
  return {
    amount0: 0n,
    amount1: getAmount1ForLiquidity(sa, sb, liquidity),
  };
}

export function computeDepositQuote(params: {
  sqrtPriceX96: bigint;
  tick: number;
  tickSpacing: number;
  widthTicks: number;
  amount0: bigint;
}): {
  tickLower: number;
  tickUpper: number;
  amount1: bigint;
  liquidity: bigint;
} {
  const tickLower = floorTick(params.tick, params.tickSpacing) - params.widthTicks / 2;
  const tickUpper = tickLower + params.widthTicks;
  const sqrtA = getSqrtPriceAtTick(tickLower);
  const sqrtB = getSqrtPriceAtTick(tickUpper);

  if (params.amount0 <= 0n) {
    return { tickLower, tickUpper, amount1: 0n, liquidity: 0n };
  }

  if (params.sqrtPriceX96 <= sqrtA) {
    const liquidity = getLiquidityForAmount0(sqrtA, sqrtB, params.amount0);
    return { tickLower, tickUpper, amount1: 0n, liquidity };
  }

  if (params.sqrtPriceX96 >= sqrtB) {
    return { tickLower, tickUpper, amount1: 0n, liquidity: 0n };
  }

  const liquidity0 = getLiquidityForAmount0(params.sqrtPriceX96, sqrtB, params.amount0);
  const rawAmount1 = getAmount1ForLiquidity(sqrtA, params.sqrtPriceX96, liquidity0);
  // Add 1 wei ceiling so factory getLiquidityForAmounts matches liquidity0 without truncating down.
  const amount1 = rawAmount1 > 0n ? rawAmount1 + 1n : 0n;
  const liquidity = getLiquidityForAmounts(
    params.sqrtPriceX96,
    sqrtA,
    sqrtB,
    params.amount0,
    amount1
  );

  return { tickLower, tickUpper, amount1, liquidity };
}

export function computeUncollectedFees(params: {
  liquidity: bigint;
  feeGrowthInside0X128: bigint;
  feeGrowthInside0LastX128: bigint;
  feeGrowthInside1X128: bigint;
  feeGrowthInside1LastX128: bigint;
}): { fees0: bigint; fees1: bigint } {
  if (params.liquidity <= 0n) {
    return { fees0: 0n, fees1: 0n };
  }
  const delta0 =
    (params.feeGrowthInside0X128 - params.feeGrowthInside0LastX128) & MAX_UINT256;
  const delta1 =
    (params.feeGrowthInside1X128 - params.feeGrowthInside1LastX128) & MAX_UINT256;
  return {
    fees0: (delta0 * params.liquidity) / Q128,
    fees1: (delta1 * params.liquidity) / Q128,
  };
}

export function tickToPrice(tick: number, decimals0 = 18, decimals1 = 18): number {
  const raw = Math.pow(1.0001, tick);
  const decimalAdjust = Math.pow(10, decimals0 - decimals1);
  return raw * decimalAdjust;
}

export function formatPrice(price: number): string {
  if (!Number.isFinite(price) || price <= 0) return "0.0000";
  if (price >= 1000) return price.toLocaleString("en-US", { maximumFractionDigits: 2 });
  if (price >= 10) return price.toFixed(3);
  if (price >= 0.01) return price.toFixed(4);
  return price.toPrecision(4);
}

export function formatTokenUnits(
  amount: bigint,
  decimals = 18,
  maxFractionDigits = 2
): string {
  const negative = amount < 0n;
  const abs = negative ? -amount : amount;
  const divisor = 10n ** BigInt(decimals);
  const whole = abs / divisor;
  const remainder = abs % divisor;

  const wholeFormatted = whole.toLocaleString("en-US");
  if (maxFractionDigits <= 0) {
    return negative ? `-${wholeFormatted}` : wholeFormatted;
  }

  const fracPadded = remainder.toString().padStart(decimals, "0");
  const fracSliced = fracPadded.slice(0, maxFractionDigits);
  const sign = negative ? "-" : "";
  return `${sign}${wholeFormatted}.${fracSliced}`;
}

export function tokenUnitsToNumber(amount: bigint, decimals = 18): number {
  const scale = Math.min(decimals, 6);
  const divisor = 10n ** BigInt(decimals - scale);
  return Number(amount / divisor) / Math.pow(10, scale);
}

export function parseTokenAmount(
  raw: string,
  decimals = 18,
  options?: { maxValue?: bigint }
): { ok: true; value: bigint } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: "Enter an amount to deposit." };
  }
  if (/[,\s]/.test(trimmed)) {
    return { ok: false, error: "Use plain digits and a dot (no commas or spaces)." };
  }
  if (/[eE+-]/.test(trimmed)) {
    return { ok: false, error: "Scientific notation and signs are not allowed." };
  }
  if (!/^\d+(\.\d+)?$/.test(trimmed)) {
    return { ok: false, error: "Enter a valid positive decimal number." };
  }

  const [wholePart, fracPart = ""] = trimmed.split(".");
  if (fracPart.length > decimals) {
    return {
      ok: false,
      error: `At most ${decimals} decimal places are supported.`,
    };
  }

  const fracPadded = fracPart.padEnd(decimals, "0");
  const value = BigInt(wholePart) * 10n ** BigInt(decimals) + BigInt(fracPadded || "0");

  if (value <= 0n) {
    return { ok: false, error: "Amount must be greater than zero." };
  }

  const cap = options?.maxValue ?? MAX_UINT128;
  if (value > cap) {
    return { ok: false, error: "Amount exceeds the maximum uint128 deposit limit." };
  }

  return { ok: true, value };
}

export function tokenIdToSalt(tokenId: bigint): `0x${string}` {
  return `0x${tokenId.toString(16).padStart(64, "0")}`;
}
