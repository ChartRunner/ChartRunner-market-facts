// Funding rates from different sources in one unit, measured in S0 (04.12.2026, see fixtures/README.md):
// - CoinGecko `funding_rate` is PERCENT per funding interval of the venue (Binance/Bybit/OKX 0.01 = raw 0.0001 per 8 h;
//   Hyperliquid 0.00125 = raw 0.0000125 per 1 h). CoinGecko does not say the interval: it must come from another source.
// - Venues (Binance lastFundingRate, Bybit fundingRate, OKX fundingRate, Hyperliquid funding) send a FRACTION per interval.
// - Phoenix /v1/market/{s}/stats/latest `current_funding_rate` is PERCENT per hour; /v1/funding/overview points carry
//   fundingAmountPerUnit and markPrice, whose ratio is the FRACTION per hour (their `fundingRate` field is basis points).
// Internally a rate is always a fraction per interval plus the interval in hours.

import { type Fact, type SourceId, fact, missing } from "./fact";

export interface FundingRate {
  /** Fraction paid per interval (0.0001 = 0.01 %). Positive: longs pay shorts. */
  perInterval: number;
  intervalHours: number;
}

const HOURS_PER_YEAR = 8760;

function rate(perInterval: number | null, intervalHours: number | null): FundingRate | null {
  if (perInterval === null || intervalHours === null) return null;
  if (!Number.isFinite(perInterval) || !Number.isFinite(intervalHours) || intervalHours <= 0) return null;
  return { perInterval, intervalHours };
}

/** CoinGecko derivatives `funding_rate` (percent per interval) plus the interval from another source. */
export function fromCoinGeckoPct(
  pct: number | null,
  interval: Fact<number>,
  asOf: string | null,
): Fact<FundingRate> {
  if (pct === null) return missing("coingecko", "CoinGecko lists no funding rate for this market", asOf);
  if (interval.value === null) return missing("coingecko", `funding interval unknown (${interval.reason ?? "no source"})`, asOf);
  const r = rate(pct / 100, interval.value);
  if (!r) return missing("coingecko", "funding rate or interval not usable", asOf);
  return fact(r, "coingecko", asOf, interval.assumption ?? `interval ${interval.value} h from ${interval.source}`);
}

/** A venue's own raw rate (fraction per interval) with the interval the same venue states. */
export function fromVenueFraction(source: SourceId, fraction: number | null, intervalHours: number | null, asOf: string | null): Fact<FundingRate> {
  const r = rate(fraction, intervalHours);
  return r ? fact(r, source, asOf) : missing(source, fraction === null ? "venue sent no funding rate" : "funding interval unknown", asOf);
}

/** Phoenix stats/latest `current_funding_rate`: percent per hour. */
export function fromPhoenixPctPerHour(pctPerHour: number | null, asOf: string | null): Fact<FundingRate> {
  const r = rate(pctPerHour === null ? null : pctPerHour / 100, 1);
  return r ? fact(r, "phoenix", asOf) : missing("phoenix", "Phoenix sent no current funding rate", asOf);
}

/** One Phoenix funding/overview point: fundingAmountPerUnit / markPrice is the fraction for that hour. */
export function fromPhoenixPoint(fundingAmountPerUnit: number | null, markPrice: number | null, asOf: string | null): Fact<FundingRate> {
  if (fundingAmountPerUnit === null || markPrice === null || markPrice <= 0) return missing("phoenix", "point without amount or mark price", asOf);
  const r = rate(fundingAmountPerUnit / markPrice, 1);
  return r ? fact(r, "phoenix", asOf) : missing("phoenix", "point not usable", asOf);
}

/** Fraction per hour. */
export function perHour(r: FundingRate): number {
  return r.perInterval / r.intervalHours;
}

/** Simple annual rate in percent (no compounding): per hour × 8760 × 100. */
export function aprPct(r: FundingRate): number {
  return perHour(r) * HOURS_PER_YEAR * 100;
}

/** Same fact, as an annual percentage. A missing rate stays missing with its reason. */
export function aprFact(f: Fact<FundingRate>): Fact<number> {
  if (f.value === null) return missing(f.source, f.reason ?? "no funding rate", f.asOf);
  return fact(aprPct(f.value), f.source, f.asOf, f.assumption);
}

/**
 * Funding paid (negative) or received (positive) by a position over `hours`, at the current rate held constant.
 * Positive rate: longs pay. This is a projection; the UI says so.
 */
export function holdingCashflowUsd(notionalUsd: number, side: "long" | "short", r: FundingRate, hours: number): number {
  const paid = notionalUsd * perHour(r) * hours;
  return side === "long" ? -paid : paid;
}
