// One practice limit for every market (decided 04.12.2026): an opening order may
// use at most 1 % of the pool's liquidity; a market without a pool uses 1 % of its 24 h traded value, as perps do
// today in ChartRunner's spot practice (POOL_SHARE = 0.01). No liquidity and no volume: no fill.

import { type Fact, fact, missing } from "./fact";

/** Must stay equal to ChartRunner's spot practice POOL_SHARE. */
export const PRACTICE_SHARE = 0.01;

export interface PracticeBasis {
  liquidityUsd: Fact<number>;
  volume24hUsd: Fact<number>;
}

/** Largest opening order in USD a practice fill may take, with the figure it rests on. */
export function practiceCapacityUsd(b: PracticeBasis): Fact<number> {
  const liq = b.liquidityUsd;
  if (liq.value !== null && liq.value > 0) return fact(liq.value * PRACTICE_SHARE, liq.source, liq.asOf, "1 % of pool liquidity");
  const vol = b.volume24hUsd;
  if (vol.value !== null && vol.value > 0) return fact(vol.value * PRACTICE_SHARE, vol.source, vol.asOf, "1 % of 24 h traded value (no pool)");
  return missing(liq.source, "no pool liquidity and no 24 h volume known: no practice fill", liq.asOf);
}
