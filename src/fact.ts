// A Fact is one number or status shown to a user, together with where it came from and how old it is.
// Rule ("a dash rather than a number"): a missing value is null with a reason, never 0 or a guess,
// and asOf is the source's own timestamp, never the time we fetched it. A value that rests on an assumption the
// source did not state (for example a funding interval taken from another source) names it in `assumption`.

/** Where a value came from. Free text is allowed for venues; these are the ones the package knows. */
export type SourceId =
  | "coingecko"
  | "geckoterminal"
  | "binance"
  | "bybit"
  | "okx"
  | "hyperliquid"
  | "phoenix"
  | "store"
  | "chartrunner"
  | (string & {});

export interface Fact<T> {
  value: T | null;
  source: SourceId;
  /** ISO time the source says the value is from; null when the source gives none (then the UI shows "time unknown"). */
  asOf: string | null;
  /** Required when value is null: why there is no value. */
  reason?: string;
  /** Set when the value depends on something not in this source (for example an interval from another source). */
  assumption?: string;
}

/** A present value. Non-finite numbers become a missing fact, so NaN or Infinity never reach a screen. */
export function fact<T>(value: T, source: SourceId, asOf: string | null, assumption?: string): Fact<T> {
  if (typeof value === "number" && !Number.isFinite(value)) return missing(source, "not a finite number", asOf);
  const f: Fact<T> = { value, source, asOf };
  if (assumption) f.assumption = assumption;
  return f;
}

/** No value: the reason is mandatory. */
export function missing<T = never>(source: SourceId, reason: string, asOf: string | null = null): Fact<T> {
  return { value: null, source, asOf, reason };
}

export function isPresent<T>(f: Fact<T>): f is Fact<T> & { value: T } {
  return f.value !== null;
}

/** Unix seconds (as CoinGecko and Phoenix send them) to ISO; null for anything that is not a plausible time. */
export function isoFromUnixSeconds(s: unknown): string | null {
  const n = typeof s === "string" ? Number(s) : s;
  if (typeof n !== "number" || !Number.isFinite(n) || n <= 0) return null;
  return new Date(n * 1000).toISOString();
}

/** Unix milliseconds to ISO; null for anything that is not a plausible time. */
export function isoFromUnixMs(ms: unknown): string | null {
  const n = typeof ms === "string" ? Number(ms) : ms;
  if (typeof n !== "number" || !Number.isFinite(n) || n <= 0) return null;
  return new Date(n).toISOString();
}

/** A string number from an API ("61.49") to a number; null when it is not one. Never 0 for garbage. */
export function num(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string" || v.trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** Age of a fact in seconds at `now`; null when the fact has no time. */
export function ageSeconds(f: Fact<unknown>, now: Date): number | null {
  if (!f.asOf) return null;
  const t = Date.parse(f.asOf);
  return Number.isFinite(t) ? Math.round((now.getTime() - t) / 1000) : null;
}
