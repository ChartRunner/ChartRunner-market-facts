// Basis is computed here, never taken from CoinGecko: in S0 (04.12.2026) CoinGecko's `index_basis_percentage` had the
// opposite sign of (last − index)/index for Binance SOL, and the /derivatives `basis` for OKX matched neither sign nor
// size of its own price and index. CoinGecko's value may be shown only as a comparison (see compare.ts).

import { type Fact, fact, missing } from "./fact";

/** (perp − index) / index in percent. Both prices must come from the same source and moment; the caller passes that source. */
export function basisPct(perp: Fact<number>, index: Fact<number>): Fact<number> {
  if (perp.value === null || index.value === null) return missing(perp.source, "perp or index price missing", perp.asOf);
  if (perp.source !== index.source) return missing(perp.source, "perp and index from different sources", perp.asOf);
  if (perp.value <= 0 || index.value <= 0) return missing(perp.source, "price not positive", perp.asOf);
  return fact(((perp.value - index.value) / index.value) * 100, perp.source, perp.asOf);
}

/** Largest relative gap two spot quotes may have before the Solana-spot basis is withheld (plan coingecko-market-facts). */
export const SPOT_AGREEMENT_PCT = 0.5;

/**
 * Basis of a perp against Solana spot. Needs two spot quotes that agree within SPOT_AGREEMENT_PCT; their mean is the
 * reference. One quote alone is not enough: a single pool can be off.
 */
export function solanaSpotBasisPct(perp: Fact<number>, spotA: Fact<number>, spotB: Fact<number>): Fact<number> {
  if (perp.value === null || perp.value <= 0) return missing(perp.source, "perp price missing", perp.asOf);
  if (spotA.value === null || spotB.value === null || spotA.value <= 0 || spotB.value <= 0)
    return missing(spotA.source, "two Solana spot quotes needed", spotA.asOf);
  const gap = (Math.abs(spotA.value - spotB.value) / Math.min(spotA.value, spotB.value)) * 100;
  if (gap > SPOT_AGREEMENT_PCT) return missing(spotA.source, `spot sources disagree by ${gap.toFixed(2)} %`, spotA.asOf);
  const ref = (spotA.value + spotB.value) / 2;
  return fact(((perp.value - ref) / ref) * 100, perp.source, perp.asOf, `spot reference: mean of ${spotA.source} and ${spotB.source}`);
}
