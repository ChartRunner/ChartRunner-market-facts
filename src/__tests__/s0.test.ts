// Checks against real responses recorded in S0 (04.12.2026, fixtures/s0, see fixtures/README.md). Each venue number is
// compared with the same venue's raw value from the same run, never with CoinGecko alone.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  aprPct,
  basisPct,
  compareNumbers,
  fact,
  fromPhoenixPctPerHour,
  fromPhoenixPoint,
  fromVenueFraction,
  fundingRate,
  holdersTrendPct,
  num,
  parseDerivatives,
  parseExchangeTickers,
  parsePools,
  parseTokenInfo,
  parseTopHolders,
  parseTopTraders,
  parseMegafilter,
  perHour,
} from "../index";

const fx = (name: string): unknown => JSON.parse(readFileSync(new URL(`../../fixtures/s0/${name}`, import.meta.url), "utf8"));

describe("CoinGecko funding_rate is percent per venue interval (S0)", () => {
  const rows = parseDerivatives(fx("cg_derivatives.json"));
  const binanceSol = rows.find((r) => r.market === "Binance (Futures)" && r.indexId === "SOL")!;

  it("Binance SOL: CoinGecko 0.01 equals Binance's own lastFundingRate 0.0001 per 8 h", () => {
    const premium = fx("binance_premium_sol.json") as { lastFundingRate: string; time: number };
    const info = (fx("binance_fundinginfo_sol.json") as { fundingIntervalHours: number }[])[0]!;
    const interval = fact(info.fundingIntervalHours, "binance", null);
    const cg = fundingRate(binanceSol, interval);
    const raw = fromVenueFraction("binance", num(premium.lastFundingRate), info.fundingIntervalHours, null);
    expect(cg.value).not.toBeNull();
    expect(cg.value!.perInterval).toBeCloseTo(raw.value!.perInterval, 12);
    expect(cg.assumption).toContain("from binance");
    expect(aprPct(cg.value!)).toBeCloseTo(0.0001 * 3 * 365 * 100, 9); // 10.95 % a year
  });

  it("Hyperliquid: CoinGecko 0.00125 equals raw 0.0000125 per 1 h, so the interval decides the annual rate", () => {
    const hl = fx("hyperliquid_ctx.json") as [{ universe: { name: string }[] }, { funding: string }[]];
    const btcRaw = num(hl[1][hl[0].universe.findIndex((u) => u.name === "BTC")]!.funding);
    const btc = parseDerivatives(fx("cg_derivatives.json")).find((r) => r.market === "Hyperliquid (Futures)" && r.indexId === "BTC")!;
    const asIfHourly = fundingRate(btc, fact(1, "hyperliquid", null));
    const asIf8h = fundingRate(btc, fact(8, "test", null));
    expect(asIfHourly.value!.perInterval).toBeCloseTo(btcRaw!, 12);
    expect(aprPct(asIfHourly.value!) / aprPct(asIf8h.value!)).toBeCloseTo(8, 9);
  });

  it("without an interval there is no rate, never a guessed 8 h", () => {
    const r = fundingRate(binanceSol, { value: null, source: "binance", asOf: null, reason: "fundingInfo not loaded" });
    expect(r.value).toBeNull();
    expect(r.reason).toContain("interval unknown");
  });

  it("keeps CoinGecko's own time, not the fetch time", () => {
    expect(binanceSol.fundingPct.asOf).toBe(new Date(1796415349 * 1000).toISOString());
  });
});

describe("basis is computed, CoinGecko's figure only compared (S0)", () => {
  it("Binance SOL: (last − index)/index is +0.013 %, CoinGecko reports −0.013 → differs", () => {
    const t = parseExchangeTickers(fx("cg_derivatives_binance.json"), "binance_futures", "Binance (Futures)").find((x) => x.symbol === "SOLUSDT")!;
    const own = basisPct(t.price, t.index);
    expect(own.value!).toBeCloseTo(((61.58 - 61.57198114) / 61.57198114) * 100, 9);
    expect(own.value!).toBeGreaterThan(0);
    expect(t.basisReported.value).toBeCloseTo(-0.013, 9);
    expect(compareNumbers(own, t.basisReported, 10, 0.001).status).toBe("differs");
  });
});

describe("Phoenix (S0)", () => {
  it("stats/latest is percent per hour: × 8760 matches Phoenix's own annualized figure", () => {
    const s = fx("phoenix_stats_sol.json") as { current_funding_rate: number; annualized_funding_rate: number; eight_hour_funding_rate: number };
    const r = fromPhoenixPctPerHour(s.current_funding_rate, null);
    expect(aprPct(r.value!)).toBeCloseTo(s.annualized_funding_rate, 6);
    expect(perHour(r.value!) * 8 * 100).toBeCloseTo(s.eight_hour_funding_rate, 6);
  });

  it("funding/overview: amount / mark is the hourly fraction; its fundingRate field is basis points", () => {
    const o = fx("phoenix_funding_sol.json") as { points: { fundingAmountPerUnit: string; markPrice: string; fundingRate: string }[] };
    for (const p of o.points) {
      const r = fromPhoenixPoint(num(p.fundingAmountPerUnit), num(p.markPrice), null);
      expect(perHour(r.value!) * 10_000).toBeCloseTo(num(p.fundingRate)!, 6);
    }
  });
});

describe("token risk facts", () => {
  it("GeckoTerminal keyless token info gives every risk field; 'unknown' honeypot stays unknown", () => {
    const t = parseTokenInfo(fx("gt_token_info_bonk.json"), "geckoterminal");
    expect(t.gtScore.value).toBeCloseTo(57.03318181818182, 9);
    expect(t.holders.value).toBe(1015162);
    expect(t.top10Pct.value).toBeCloseTo(40.7008, 9);
    expect(t.holders.asOf).toBe("2026-12-04T20:27:47Z");
    expect(t.mintAuthority.value).toBe("no");
    expect(t.freezeAuthority.value).toBe("no");
    expect(t.honeypot.value).toBe("unknown");
    expect(t.gtScore.asOf).toBeNull(); // the response gives no time for it
  });

  it("top holders and the holder trend (paid plan)", () => {
    const th = parseTopHolders(fx("cg_top_holders_bonk.json"));
    expect(th.holders[0]!.pct).toBeCloseTo(10.3951, 9);
    const trend = holdersTrendPct(fx("cg_holders_chart_bonk.json"));
    expect(trend.value!).toBeCloseTo(((1015162 - 1026582) / 1026582) * 100, 9);
    expect(trend.asOf).toBe("2026-12-04T20:43:14.552Z");
  });
});

describe("pools as a liquidity source (EVM practice)", () => {
  it("Base trending pools carry reserve_in_usd; no per-pool time is invented", () => {
    const pools = parsePools(fx("gt_trending_base.json"), "base", "geckoterminal");
    expect(pools.length).toBe(2);
    expect(pools[0]!.liquidityUsd.value).toBeGreaterThan(0);
    expect(pools[0]!.liquidityUsd.asOf).toBeNull();
  });
});

describe("pools: base token, 24h change, megafilter, top traders", () => {
  it("a pool names its base token from relationships (Base trending, S0)", () => {
    const [p] = parsePools(fx("gt_trending_base.json"), "base", "geckoterminal");
    expect(p!.baseToken).toBe("0x25157582e96bc70344b92c402e29f5196e1c47d9");
    expect(p!.priceChange24hPct.value).toBeCloseTo(2984.345, 3);
  });

  it("megafilter rows take their network from relationships, not from the caller", () => {
    const rows = parseMegafilter({
      data: [
        {
          id: "arbitrum_0x1111111111111111111111111111111111111111",
          attributes: { address: "0x1111111111111111111111111111111111111111", reserve_in_usd: "12000", volume_usd: { h24: "5000" }, base_token_price_usd: "1.5" },
          relationships: { network: { data: { id: "arbitrum" } }, base_token: { data: { id: "arbitrum_0x2222222222222222222222222222222222222222" } } },
        },
      ],
    });
    expect(rows[0]!.network).toBe("arbitrum");
    expect(rows[0]!.baseToken).toBe("0x2222222222222222222222222222222222222222");
    expect(rows[0]!.liquidityUsd.source).toBe("coingecko");
  });

  it("a pool without a 24h change stays missing, never 0", () => {
    const rows = parsePools({ data: [{ id: "base_0xab", attributes: { address: "0xab", reserve_in_usd: null } }] }, "base", "geckoterminal");
    expect(rows[0]!.priceChange24hPct.value).toBeNull();
    expect(rows[0]!.liquidityUsd.value).toBeNull();
    expect(rows[0]!.liquidityUsd.reason).toBeTruthy();
    expect(rows[0]!.baseToken).toBeNull();
  });

  it("top traders: rows with numbers; an empty list is missing with a reason", () => {
    const ok = parseTopTraders({ data: { attributes: { traders: [{ address: "abc", realized_pnl_usd: "1200.5", unrealized_pnl_usd: null, total_buy_usd: "10", total_sell_usd: "20" }] } } });
    expect(ok.value![0]!.realizedPnlUsd).toBe(1200.5);
    expect(ok.value![0]!.unrealizedPnlUsd).toBeNull();
    const none = parseTopTraders({ data: { attributes: { traders: [] } } });
    expect(none.value).toBeNull();
    expect(none.reason).toBeTruthy();
  });
});
