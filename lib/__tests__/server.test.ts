// Server layer of the demo: fetch is faked with the S0 answers; no network.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FUNDING_VENUES, fundingAcross, practiceCapacity, resetBudgetForTests, topTraders } from "../server";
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

describe("practiceCapacity", () => {
  it("1 % of the pool's liquidity, from GeckoTerminal", async () => {
    const pool = (fx("gt_trending_base.json") as { data: unknown[] }).data[0];
    const c = await practiceCapacity("robinhood", "0x1111111111111111111111111111111111111111", deps({ "/pools/0x1111": () => json({ data: pool }) }));
    expect(c.liquidityUsd.value).toBeGreaterThan(0);
    expect(c.capacityUsd.value).toBeCloseTo(c.liquidityUsd.value! * 0.01, 6);
  });

  it("no pool: no capacity (no practice fill), with a reason", async () => {
    const c = await practiceCapacity("robinhood", "0x2222222222222222222222222222222222222222", deps({ "/pools/0x2222": () => json({ data: null }) }));
    expect(c.capacityUsd.value).toBeNull();
    expect(c.capacityUsd.reason).toBeTruthy();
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
    const f = await topTraders("solana", "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", deps({ "/top_traders": () => json({ error: "Not found" }, 404) }, { COINGECKO_API_KEY: "test-key", COINGECKO_KEY_TYPE: "pro" }));
    expect(f.value).toBeNull();
    expect(f.reason).toMatch(/1 Sep 2023/);
  });
});

describe("budget and key", () => {
  it("past 25 CoinGecko calls a minute the next call is refused before it is made", async () => {
    let calls = 0;
    const d = { env: {}, now: () => 1_900_000_000_000, fetchImpl: (async () => ((calls += 1), json({ data: null }))) as unknown as typeof fetch };
    for (let i = 0; i < 25; i++) await practiceCapacity("base", `0x${String(i).padStart(40, "a")}`, d);
    await expect(practiceCapacity("base", `0x${"b".repeat(40)}`, d)).rejects.toThrow(/budget/);
    expect(calls).toBe(25);
  });

  it("the key travels in a header, never in the URL", async () => {
    const seen: { url: string; headers: Record<string, string> }[] = [];
    const d = {
      env: { COINGECKO_API_KEY: "test-key-123", COINGECKO_KEY_TYPE: "demo" },
      fetchImpl: (async (u: RequestInfo | URL, init?: RequestInit) => (seen.push({ url: String(u), headers: (init?.headers ?? {}) as Record<string, string> }), json({ data: null }))) as unknown as typeof fetch,
    };
    await practiceCapacity("base", `0x${"c".repeat(40)}`, d);
    expect(seen[0]!.url).not.toContain("test-key-123");
    expect(seen[0]!.headers["x-cg-demo-api-key"]).toBe("test-key-123");
  });
});
