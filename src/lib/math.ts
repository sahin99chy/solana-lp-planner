// LP math: fee income vs impermanent loss, all in plain, auditable formulas.
//
// Fee income estimate:
//   fees = 24h volume x fee rate x holding days x (your deposit / pool TVL)
// This assumes volume stays at its current 24h level for the whole holding
// period. That assumption is shown next to every result.
//
// Impermanent loss for a price ratio r (new price / old price):
//   IL = 2 * sqrt(r) / (1 + r) - 1
// IL is negative (a loss) for any r != 1. The loss in USD on a deposit is
// deposit x |IL|.
//
// Break-even: the price move (up or down) at which the IL loss exactly
// equals the fee income, solved numerically by bisection.

export interface PlanInputs {
  depositUsd: number;
  holdingDays: number;
  /** Fee rate as a fraction, e.g. 0.0025 = 0.25% */
  feeRate: number;
  /** Expected price move of the base token vs the quote, as a fraction.
   *  +0.20 means the base token rises 20% against the quote. */
  priceMovePct: number;
  volume24hUsd: number;
  tvlUsd: number;
}

export interface PlanResult {
  /** Fee income in USD over the holding period */
  feeIncomeUsd: number;
  /** Impermanent loss as a fraction (negative number, e.g. -0.0196) */
  ilFraction: number;
  /** IL loss in USD on the deposit */
  ilLossUsd: number;
  /** Net outcome in USD: fees minus IL loss */
  netUsd: number;
  /** Net outcome as % of the deposit */
  netPct: number;
  /** Annualised fee APR implied by current volume */
  feeAprPct: number;
  /** Price move up (%) at which fees exactly cover IL */
  breakEvenUpPct: number | null;
  /** Price move down (%) at which fees exactly cover IL */
  breakEvenDownPct: number | null;
  /** Your share of the pool */
  poolSharePct: number;
}

/** IL fraction for a price ratio r (new/old). Negative = loss. */
export function impermanentLoss(r: number): number {
  if (r <= 0) return -1;
  return (2 * Math.sqrt(r)) / (1 + r) - 1;
}

export function planPosition(inputs: PlanInputs): PlanResult {
  const { depositUsd, holdingDays, feeRate, priceMovePct, volume24hUsd, tvlUsd } = inputs;
  const poolShare = tvlUsd > 0 ? depositUsd / tvlUsd : 0;
  const feeIncomeUsd = volume24hUsd * feeRate * holdingDays * poolShare;
  const r = 1 + priceMovePct;
  const ilFraction = impermanentLoss(r);
  const ilLossUsd = depositUsd * Math.abs(ilFraction);
  const netUsd = feeIncomeUsd - ilLossUsd;
  const netPct = depositUsd > 0 ? netUsd / depositUsd : 0;
  const feeAprPct = depositUsd > 0 ? (feeIncomeUsd / depositUsd) * (365 / Math.max(holdingDays, 1)) : 0;
  const poolSharePct = poolShare * 100;

  return {
    feeIncomeUsd,
    ilFraction,
    ilLossUsd,
    netUsd,
    netPct,
    feeAprPct,
    breakEvenUpPct: findBreakEven(feeIncomeUsd, depositUsd, 'up'),
    breakEvenDownPct: findBreakEven(feeIncomeUsd, depositUsd, 'down'),
    poolSharePct,
  };
}

/** Find the |price move| where |IL| equals the fee income, on one side. */
function findBreakEven(feeIncomeUsd: number, depositUsd: number, side: 'up' | 'down'): number | null {
  if (depositUsd <= 0 || feeIncomeUsd <= 0) return null;
  const target = feeIncomeUsd / depositUsd; // IL fraction that fees cover
  if (target >= 0.5) return null; // IL never reaches 50% in the searched range
  // Search r in (1, 4] for up, [0.25, 1) for down. |IL| grows with |move|.
  let lo = side === 'up' ? 1 : 0.25;
  let hi = side === 'up' ? 4 : 1;
  const f = (r: number) => Math.abs(impermanentLoss(r));
  // f(lo) is 0 on the up side; on the down side f(0.25) is large. Bisect on
  // the side where f crosses target.
  if (side === 'up') {
    if (f(hi) < target) return null;
    for (let i = 0; i < 60; i++) {
      const mid = (lo + hi) / 2;
      if (f(mid) < target) lo = mid;
      else hi = mid;
    }
    return ((hi - 1) * 100);
  }
  if (f(lo) < target) return null;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (f(mid) > target) lo = mid;
    else hi = mid;
  }
  return ((1 - lo) * 100);
}

/** Default LP fee rate per DEX (fraction). Meteora is dynamic; 0.25% is a
 *  starting assumption the user can edit. Orca whirlpools vary by tier. */
export function defaultFeeRate(dexId: string | null | undefined): number {
  switch ((dexId ?? '').toLowerCase()) {
    case 'raydium':
      return 0.0025;
    case 'orca':
      return 0.003;
    case 'meteora':
    case 'meteora-dlmm':
      return 0.0025;
    case 'pumpswap':
      return 0.0025;
    default:
      return 0.0025;
  }
}

/** Format helpers ------------------------------------------------------ */

export function fmtUsd(n: number, digits = 2): string {
  if (!isFinite(n)) return '—';
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  if (abs >= 10_000) return `$${n.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
  return `$${n.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

export function fmtPct(n: number, digits = 1): string {
  if (!isFinite(n)) return '—';
  return `${(n * 100).toFixed(digits)}%`;
}

export function fmtSignedPct(n: number, digits = 1): string {
  if (!isFinite(n)) return '—';
  const sign = n > 0 ? '+' : '';
  return `${sign}${(n * 100).toFixed(digits)}%`;
}

export function fmtSignedUsd(n: number, digits = 2): string {
  if (!isFinite(n)) return '—';
  const sign = n > 0 ? '+' : '−';
  return `${sign}${fmtUsd(Math.abs(n), digits)}`;
}
