// The red cases the plan names: missing data is missing (never 0), times are never invented, sources are never mixed.
import { describe, expect, it } from "vitest";
import {
  PRACTICE_SHARE,
  basisPct,
  cgEndpoints,
  CgConfigError,
  compareNumbers,
  compareStatus,
  fact,
  fromVenueFraction,
  holdingCashflowUsd,
  missing,
  num,
  parseDerivatives,
  practiceCapacityUsd,
  solanaSpotBasisPct,
} from "../index";

describe("facts", () => {
  it("NaN and Infinity become missing, not a number on screen", () => {
    expect(fact(Number.NaN, "x", null).value).toBeNull();
    expect(fact(Number.POSITIVE_INFINITY, "x", null).reason).toBeTruthy();
  });
  it("num never turns garbage into 0", () => {
    expect(num("")).toBeNull();
    expect(num("abc")).toBeNull();
    expect(num(null)).toBeNull();
    expect(num("0")).toBe(0);
  });
});

describe("CoinGecko rows", () => {
  it("a missing funding_rate is missing with a reason, an expired contract is dropped", () => {
    const rows = parseDerivatives([
      { market: "X (Futures)", symbol: "SOLUSDT", index_id: "SOL", contract_type: "perpetual", price: "60", index: 60, funding_rate: null, last_traded_at: 1796415349, expired_at: null },
      { market: "Y (Futures)", symbol: "SOL-0326", index_id: "SOL", contract_type: "perpetual", price: "60", index: 60, funding_rate: 0.01, last_traded_at: 1796415349, expired_at: 1800000000 },
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.fundingPct.value).toBeNull();
    expect(rows[0]!.fundingPct.reason).toMatch(/no funding rate/);
  });
  it("no last_traded_at → asOf null, never the fetch time", () => {
    const rows = parseDerivatives([{ market: "X", symbol: "S", index_id: "SOL", contract_type: "perpetual", price: 1, index: 1, funding_rate: 0.01 }]);
    expect(rows[0]!.price.asOf).toBeNull();
  });
});

describe("funding", () => {
  it("venue rate without interval is missing", () => {
    expect(fromVenueFraction("okx", 0.0001, null, null).value).toBeNull();
  });
  it("positive rate: the long pays, the short receives", () => {
    const r = { perInterval: 0.0001, intervalHours: 8 };
    expect(holdingCashflowUsd(1000, "long", r, 24)).toBeCloseTo(-0.3, 12);
    expect(holdingCashflowUsd(1000, "short", r, 24)).toBeCloseTo(0.3, 12);
  });
});

describe("basis", () => {
  it("perp and index from different sources: no basis", () => {
    expect(basisPct(fact(61, "binance", null), fact(60, "coingecko", null)).value).toBeNull();
  });
  it("zero index: no basis", () => {
    expect(basisPct(fact(61, "x", null), fact(0, "x", null)).value).toBeNull();
  });
  it("Solana spot basis needs two agreeing spot quotes", () => {
    const perp = fact(61, "binance", null);
    expect(solanaSpotBasisPct(perp, fact(60, "geckoterminal", null), fact(60.1, "coingecko", null)).value).not.toBeNull();
    const off = solanaSpotBasisPct(perp, fact(60, "geckoterminal", null), fact(61, "coingecko", null));
    expect(off.value).toBeNull();
    expect(off.reason).toMatch(/disagree/);
    expect(solanaSpotBasisPct(perp, fact(60, "geckoterminal", null), missing("coingecko", "down")).value).toBeNull();
  });
});

describe("compare", () => {
  it("one source only, none, same, differs", () => {
    expect(compareNumbers(fact(1, "a", null), missing("b", "x"), 5).status).toBe("only_one");
    expect(compareNumbers(missing("a", "x"), missing("b", "x"), 5).status).toBe("none");
    expect(compareNumbers(fact(100, "a", null), fact(103, "b", null), 5).status).toBe("same");
    expect(compareNumbers(fact(100, "a", null), fact(110, "b", null), 5).status).toBe("differs");
  });
  it("'unknown' never counts as agreement", () => {
    expect(compareStatus(fact("unknown", "a", null), fact("no", "b", null), "unknown").status).toBe("only_one");
    expect(compareStatus(fact("yes", "a", null), fact("no", "b", null), "unknown").status).toBe("differs");
  });
});

describe("practice capacity: one rule for every market", () => {
  it("pool: 1 % of liquidity", () => {
    const c = practiceCapacityUsd({ liquidityUsd: fact(74736.3127, "geckoterminal", null), volume24hUsd: fact(1e6, "geckoterminal", null) });
    expect(c.value).toBeCloseTo(747.363127, 6);
    expect(c.assumption).toMatch(/pool liquidity/);
  });
  it("no pool: 1 % of 24 h volume", () => {
    const c = practiceCapacityUsd({ liquidityUsd: missing("coingecko", "no pool"), volume24hUsd: fact(2_000_000, "coingecko", null) });
    expect(c.value).toBe(20_000);
  });
  it("neither: no fill (null), never a default", () => {
    const c = practiceCapacityUsd({ liquidityUsd: missing("x", "no pool"), volume24hUsd: fact(0, "x", null) });
    expect(c.value).toBeNull();
    expect(c.reason).toMatch(/no practice fill/);
  });
  it("share stays 1 %", () => {
    expect(PRACTICE_SHARE).toBe(0.01);
  });
});

describe("endpoints", () => {
  it("keyless on-chain goes to GeckoTerminal; the key never appears in a base URL", () => {
    expect(cgEndpoints({}).onchain.base).toBe("https://api.geckoterminal.com/api/v2");
    const pro = cgEndpoints({ COINGECKO_API_KEY: "CG-test-not-real", COINGECKO_KEY_TYPE: "pro" });
    expect(pro.api.base).not.toContain("CG-test");
    expect(pro.onchain.base).not.toContain("CG-test");
    expect(pro.api.headers["x-cg-pro-api-key"]).toBe("CG-test-not-real");
  });
  it("a key without a type is a configuration error, not a guess", () => {
    expect(() => cgEndpoints({ COINGECKO_API_KEY: "CG-x" })).toThrow(CgConfigError);
  });
});

describe("key hygiene (review 09.12.2026)", () => {
  it("a key with a line break is a configuration error, so fetch never gets to quote it in an error", async () => {
    const { cgEndpoints, CgConfigError } = await import("../coingecko/endpoint");
    expect(() => cgEndpoints({ COINGECKO_API_KEY: "AAA\nBBB", COINGECKO_KEY_TYPE: "pro" })).toThrow(CgConfigError);
    expect(() => cgEndpoints({ COINGECKO_API_KEY: "AAA BBB", COINGECKO_KEY_TYPE: "demo" })).toThrow(CgConfigError);
    expect(cgEndpoints({ COINGECKO_API_KEY: " CG-abc123 \n", COINGECKO_KEY_TYPE: "pro" }).mode).toBe("pro");
  });
});
