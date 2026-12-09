// Two sources for the same field, compared without a verdict: the UI shows both values and marks a disagreement.

import type { Fact } from "./fact";

export type Agreement = "same" | "differs" | "only_one" | "none";

export interface Comparison {
  status: Agreement;
  /** Relative gap in percent of the smaller absolute value, when both are numbers. */
  gapPct: number | null;
}

/**
 * Numbers agree when their relative gap is within `tolerancePct`, or both are within `absTolerance` of each other
 * (for values near zero, such as a basis of 0.01 %). Opposite signs beyond the absolute tolerance always differ.
 */
export function compareNumbers(a: Fact<number>, b: Fact<number>, tolerancePct: number, absTolerance = 0): Comparison {
  if (a.value === null && b.value === null) return { status: "none", gapPct: null };
  if (a.value === null || b.value === null) return { status: "only_one", gapPct: null };
  const diff = Math.abs(a.value - b.value);
  const base = Math.min(Math.abs(a.value), Math.abs(b.value));
  const gapPct = base > 0 ? (diff / base) * 100 : null;
  if (diff <= absTolerance) return { status: "same", gapPct };
  if (Math.sign(a.value) !== Math.sign(b.value)) return { status: "differs", gapPct };
  return { status: gapPct !== null && gapPct <= tolerancePct ? "same" : "differs", gapPct };
}

/** Statuses (for example mint authority "yes"/"no"/"unknown") agree only when equal; "unknown" never agrees. */
export function compareStatus<T extends string>(a: Fact<T>, b: Fact<T>, unknown: T | null = null): Comparison {
  const av = a.value === unknown ? null : a.value;
  const bv = b.value === unknown ? null : b.value;
  if (av === null && bv === null) return { status: "none", gapPct: null };
  if (av === null || bv === null) return { status: "only_one", gapPct: null };
  return { status: av === bv ? "same" : "differs", gapPct: null };
}
