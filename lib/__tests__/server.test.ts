// Server layer of the demo: fetch is faked with the S0 answers; no network.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FUNDING_VENUES, KEYED_PER_DAY, cgMode, fundingAcross, poolList, practiceCapacity, resetBudgetForTests, topTraders } from "../server";
import { beforeEach } from "vitest";

beforeEach(() => resetBudgetForTests());

const fx = (name: string): unknown => JSON.parse(readFileSync(new URL(`../../fixtures/s0/${name}`, import.meta.url), "utf8"));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function fakeFetch(routes: Record<string, () => Response>): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    const url = String(input);
    const hit = Object.keys(routes).find((k) => url.includes(k));
    return hit ? routes[hit]!() : json({ error: "nope" }, 404);
  }) as typeof fetch;
}

let clock = 1_800_000_000_000;
const deps = (routes: Record<string, () => Response>, env: Record<string, string> = {}) => ({ env, fetchImpl: fakeFetch(routes), now: () => (clock += 120_000) });

describe("fundingAcross", () => {
  it("Binance SOL from CoinGecko: percent per 8 h → fraction per hour, interval named as an assumption", async () => {
    const r = await fundingAcross(
      "sol",
      deps({
        "/derivatives/exchanges/binance_futures": () => json(fx("cg_derivatives_binance.json")),
        "/stats/latest": () => json(fx("phoenix_stats_sol.json")),
      }),
    );
    expect(r.base).toBe("SOL");
    const bin = r.rows.find((x) => x.venue === "Binance")!;
    // S0: CoinGecko 0.01 (%) per 8 h = 0.0001 per 8 h = 0.0000125 per hour.
    expect(bin.perHour.value).toBeCloseTo(0.0001 / 8, 10);
    expect(bin.perHour.assumption).toMatch(/8 h/);
    expect(bin.apr.value).toBeCloseTo(10.95, 2);
    // Phoenix from its own API: percent per hour (S0 0.00124233968046 %/h).
    const phx = r.rows.find((x) => x.venue === "Phoenix (Solana)")!;
    expect(phx.perHour.value).toBeCloseTo(0.0000124233968046, 12);
    expect(phx.perHour.source).toBe("phoenix");
  });

  it("a venue that does not answer is a dash with a reason, never 0; the spread needs two venues", async () => {
    const r = await fundingAcross("BTC", deps({ "/stats/latest": () => json({}, 500) }));
    for (const row of r.rows) {
      expect(row.perHour.value).toBeNull();
      expect(row.perHour.reason).toBeTruthy();
    }
    expect(r.spreadPts.value).toBeNull();
    expect(r.rows.map((x) => x.venue)).toEqual([...FUNDING_VENUES.map((v) => v.name), "Phoenix (Solana)"]);
  });

  it("refuses an asset that is not a plain ticker", async () => {
    await expect(fundingAcross("../x", deps({}))).rejects.toThrow();
  });
});

// A radar list (trending or new) holding the given pools, in GeckoTerminal's shape.
const listOf = (net: string, ...pools: { address: string; reserve?: string; volume?: string; base?: string }[]) =>
  json({
    data: pools.map((p) => ({
      id: `${net}_${p.address}`,
      type: "pool",
      attributes: { address: p.address, name: "TEST / WETH", reserve_in_usd: p.reserve ?? "250000", volume_usd: { h24: p.volume ?? "90000" } },
      relationships: { base_token: { data: { id: `${net}_${p.base ?? "0x" + "e".repeat(40)}` } }, quote_token: { data: { id: `${net}_0x${"f".repeat(40)}` } }, dex: { data: { id: "uniswap" } } },
    })),
  });

describe("practiceCapacity", () => {
  it("1 % of the listed pool's liquidity, from the radar list itself", async () => {
    const pool = (fx("gt_trending_base.json") as { data: { attributes: { address: string } }[] }).data[0]!;
    const c = await practiceCapacity("base", pool.attributes.address, deps({ "/trending_pools": () => json(fx("gt_trending_base.json")), "/new_pools": () => json({ data: [] }) }));
    expect(c.liquidityUsd.value).toBeGreaterThan(0);
    expect(c.capacityUsd.value).toBeCloseTo(c.liquidityUsd.value! * 0.01, 6);
  });

  it("a pool the radar does not list: not found, no answer made up", async () => {
    const d = deps({ "/trending_pools": () => listOf("base"), "/new_pools": () => listOf("base") });
    await expect(practiceCapacity("base", `0x${"2".repeat(40)}`, d)).rejects.toThrow(/radar lists/);
  });
});

describe("topTraders", () => {
  it("without a paid key: missing with the reason, no call", async () => {
    let called = false;
    const f = await topTraders("solana", "So11111111111111111111111111111111111111112", { env: {}, fetchImpl: (async () => ((called = true), json({}))) as unknown as typeof fetch });
    expect(f.value).toBeNull();
    expect(f.reason).toMatch(/paid/);
    expect(called).toBe(false);
  });

  it("with a paid key, CoinGecko's 404 for an old token reads as unsupported (S0: BONK)", async () => {
    const pool = "0x" + "4".repeat(40);
    const f = await topTraders(
      "base",
      pool,
      deps({ "/top_traders": () => json({ error: "Not found" }, 404), "/trending_pools": () => listOf("base", { address: pool }), "/new_pools": () => listOf("base"), "/megafilter": () => json({ data: [] }) }, { COINGECKO_API_KEY: "test-key", COINGECKO_KEY_TYPE: "pro" }),
    );
    expect(f.value).toBeNull();
    expect(f.reason).toMatch(/1 Sep 2023/);
  });
});

describe("budget and key", () => {
  it("past 25 CoinGecko calls a minute the next call is refused before it is made", async () => {
    let calls = 0;
    const d = { env: {}, now: () => 1_900_000_000_000, fetchImpl: (async () => ((calls += 1), json({}, 500))) as unknown as typeof fetch };
    let last: unknown;
    for (let i = 0; i < 20; i++) await practiceCapacity("base", `0x${String(i).padStart(40, "a")}`, d).catch((e) => (last = e));
    expect(calls).toBe(25);
    expect(String(last)).toMatch(/budget/);
  });

  it("the key travels in a header, never in the URL", async () => {
    const seen: { url: string; headers: Record<string, string> }[] = [];
    const d = {
      env: { COINGECKO_API_KEY: "test-key-123", COINGECKO_KEY_TYPE: "demo" },
      fetchImpl: (async (u: RequestInfo | URL, init?: RequestInit) => (seen.push({ url: String(u), headers: (init?.headers ?? {}) as Record<string, string> }), json({ data: [] }))) as unknown as typeof fetch,
    };
    await practiceCapacity("base", `0x${"c".repeat(40)}`, d).catch(() => undefined);
    expect(seen.length).toBeGreaterThan(0);
    for (const s of seen) {
      expect(s.url).not.toContain("test-key-123");
      expect(s.headers["x-cg-demo-api-key"]).toBe("test-key-123");
    }
  });

  it("emergency brake MARKET_FACTS_KEYLESS=1: no key is sent, the public endpoints answer", async () => {
    const seen: { url: string; headers: Record<string, string> }[] = [];
    const d = {
      env: { COINGECKO_API_KEY: "test-key-123", COINGECKO_KEY_TYPE: "pro", MARKET_FACTS_KEYLESS: "1" },
      fetchImpl: (async (u: RequestInfo | URL, init?: RequestInit) => (seen.push({ url: String(u), headers: (init?.headers ?? {}) as Record<string, string> }), json({ data: [] }))) as unknown as typeof fetch,
    };
    expect(cgMode(d)).toBe("keyless");
    await practiceCapacity("base", `0x${"c".repeat(40)}`, d).catch(() => undefined);
    expect(seen.length).toBeGreaterThan(0);
    for (const s of seen) {
      expect(s.url).not.toContain("pro-api.coingecko.com");
      expect(JSON.stringify(s.headers)).not.toContain("test-key-123");
    }
  });

  it("past the daily keyed cap the instance falls back to the public endpoints until the next UTC day", async () => {
    let t = 23_149 * 86_400_000; // start of a UTC day
    const d = { env: { COINGECKO_API_KEY: "k", COINGECKO_KEY_TYPE: "pro" }, now: () => (t += 3_000), fetchImpl: (async () => json({}, 500)) as unknown as typeof fetch };
    expect(cgMode(d)).toBe("pro");
    for (let i = 0; i < KEYED_PER_DAY; i++) await poolList("base", i % 2 ? "new" : "trending", d).catch(() => undefined);
    expect(cgMode(d)).toBe("keyless");
    t += 86_400_000;
    expect(cgMode(d)).toBe("pro");
  });
});

describe("Hyperliquid: the venue's own figure, CoinGecko as the check", () => {
  it("09.12.2026 case: CoinGecko 0, Hyperliquid -0.0000107 per hour -> the row shows Hyperliquid's rate and marks the difference", async () => {
    const cg = { name: "Hyperliquid", tickers: [{ symbol: "SOL-USD", base: "SOL", contract_type: "perpetual", expired_at: null, funding_rate: 0, open_interest_usd: 130e6, last: 140, index: 140, converted_volume: { usd: 1e6 }, last_traded: 1765294560 }] };
    const hl = [{ universe: [{ name: "BTC" }, { name: "SOL" }] }, [{ funding: "0.0000125" }, { funding: "-0.0000107017" }]];
    const r = await fundingAcross(
      "SOL",
      deps({ "/derivatives/exchanges/hyperliquid": () => json(cg), "api.hyperliquid.xyz": () => json(hl), "/stats/latest": () => json({}, 404) }),
    );
    const row = r.rows.find((x) => x.venue === "Hyperliquid")!;
    expect(row.rate.source).toBe("hyperliquid");
    expect(row.perHour.value).toBeCloseTo(-0.0000107017, 12);
    expect(row.rate.asOf).toBeNull();
    expect(row.crossCheck?.status).toBe("differs");
  });

  it("Hyperliquid down: a dash with the reason, never CoinGecko's figure in its place", async () => {
    const cg = { name: "Hyperliquid", tickers: [{ symbol: "SOL-USD", base: "SOL", contract_type: "perpetual", expired_at: null, funding_rate: 0, open_interest_usd: 130e6, last: 140, index: 140, converted_volume: { usd: 1e6 }, last_traded: 1765294560 }] };
    const r = await fundingAcross("SOL", deps({ "/derivatives/exchanges/hyperliquid": () => json(cg), "api.hyperliquid.xyz": () => json({}, 500) }));
    const row = r.rows.find((x) => x.venue === "Hyperliquid")!;
    expect(row.perHour.value).toBeNull();
    expect(row.perHour.reason).toMatch(/Hyperliquid/);
    expect(row.crossCheck?.status).toBe("only_one");
  });
});

describe("review of 09.12.2026", () => {
  it("funding only for SOL, BTC, ETH: other perpetuals settle every 4 h or 1 h at the same venues (FARTCOIN: Binance 4 h)", async () => {
    await expect(fundingAcross("FARTCOIN", deps({}))).rejects.toThrow(/SOL, BTC, ETH/);
  });

  it("a pool that holds nothing gets no practice fill, whatever its volume", async () => {
    const pool = "0x" + "3".repeat(40);
    const c = await practiceCapacity("base", pool, deps({ "/trending_pools": () => listOf("base", { address: pool, reserve: "0", volume: "5000000" }), "/new_pools": () => listOf("base") }));
    expect(c.capacityUsd.value).toBeNull();
    expect(c.capacityUsd.reason).toMatch(/no liquidity/);
  });

  it("made-up pool addresses cost no upstream call beyond the two cached lists", async () => {
    let calls = 0;
    const d = { env: {}, now: () => 1_950_000_000_000, fetchImpl: (async () => ((calls += 1), listOf("eth"))) as unknown as typeof fetch };
    for (let i = 0; i < 5; i++) await practiceCapacity("eth", `0x${String(i).padStart(40, "d")}`, d).catch(() => undefined);
    expect(calls).toBe(2);
  });
});
