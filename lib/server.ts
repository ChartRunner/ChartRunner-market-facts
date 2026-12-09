import "server-only";
import {
  type Fact,
  type FundingRate,
  type PoolFacts,
  type TokenRiskFacts,
  type TopTrader,
  type Agreement,
  type CgEndpoints,
  aprFact,
  cgEndpoints,
  compareNumbers,
  fact,
  fromPhoenixPctPerHour,
  fromVenueFraction,
  num,
  fundingRate,
  hasProOnchain,
  missing,
  parseExchangeTickers,
  parseMegafilter,
  parsePools,
  parseTokenInfo,
  parseTopTraders,
  perHour,
  practiceCapacityUsd,
} from "@/src";

import { NETS, type Net } from "./nets";

// Server side of the demo: the only place that talks to CoinGecko and Phoenix. Answers are held 60 s (one flight per
// key, failures never cached). The key travels in a header only (src/coingecko/endpoint.ts) and never reaches the page.

const TIMEOUT_MS = 6_000;
const ADDRESS = /^(0x[0-9a-fA-F]{40}|0x[0-9a-fA-F]{64}|[1-9A-HJ-NP-Za-km-z]{32,44})$/;
/**
 * Assets of the funding view. The 8 h interval of Binance, Bybit and OKX is measured for these three only (S0, 04.12.2026);
 * other perpetuals at the same venues settle every 4 h or 1 h, so they are refused rather than shown with a wrong unit.
 */
export const FUNDING_ASSETS = ["SOL", "BTC", "ETH"] as const;
export const PHOENIX_API = "https://perp-api.phoenix.trade";
export const HYPERLIQUID_API = "https://api.hyperliquid.xyz/info";
export const ATTRIBUTION = "Data by CoinGecko API";

export type SourceKind = "not_found" | "rate_limited" | "not_configured" | "upstream" | "busy";

export class SourceError extends Error {
  constructor(
    readonly kind: SourceKind,
    message: string,
  ) {
    super(message);
    this.name = "SourceError";
  }
}

export interface Deps {
  env?: { COINGECKO_API_KEY?: string | undefined; COINGECKO_KEY_TYPE?: string | undefined; MARKET_FACTS_KEYLESS?: string | undefined };
  fetchImpl?: typeof fetch;
  now?: () => number;
}

const envOf = (d: Deps) =>
  d.env ?? { COINGECKO_API_KEY: process.env.COINGECKO_API_KEY, COINGECKO_KEY_TYPE: process.env.COINGECKO_KEY_TYPE, MARKET_FACTS_KEYLESS: process.env.MARKET_FACTS_KEYLESS };
const fetchOf = (d: Deps) => d.fetchImpl ?? fetch;
const nowOf = (d: Deps) => (d.now ?? Date.now)();

/**
 * Upstream budget per server instance: at most 25 CoinGecko calls a minute (the Demo plan allows 30). Past it the call
 * is refused before it is made, and the page shows a dash with "busy" instead of a stale or made-up number.
 */
const BUDGET_PER_MIN = 25;
let window = { start: 0, used: 0 };
function admit(now: number): boolean {
  if (now - window.start >= 60_000) window = { start: now, used: 0 };
  if (window.used >= BUDGET_PER_MIN) return false;
  window.used += 1;
  return true;
}

/**
 * Calls made with the key, per server instance and UTC day. The key cannot be capped at CoinGecko, so the demo caps
 * itself: past this many keyed calls the instance answers from the public endpoints until the next UTC day.
 */
export const KEYED_PER_DAY = 2_000;
let keyedDay = { day: -1, used: 0 };
const dayOf = (now: number) => Math.floor(now / 86_400_000);

function keyedLeft(now: number): boolean {
  if (keyedDay.day !== dayOf(now)) keyedDay = { day: dayOf(now), used: 0 };
  return keyedDay.used < KEYED_PER_DAY;
}

/**
 * The endpoints for the next call. Keyless (GeckoTerminal and the public CoinGecko API) when the emergency brake
 * MARKET_FACTS_KEYLESS=1 is set or this instance has used its keyed calls for the day; otherwise the configured key.
 */
function endpoints(deps: Deps): CgEndpoints {
  const env = envOf(deps);
  if (env.MARKET_FACTS_KEYLESS?.trim() === "1" || !keyedLeft(nowOf(deps))) return cgEndpoints({});
  return cgEndpoints(env);
}

async function getJson(deps: Deps, url: string, headers: Record<string, string>): Promise<unknown> {
  if (!admit(nowOf(deps))) throw new SourceError("busy", "upstream budget for this minute is used up");
  if ("x-cg-pro-api-key" in headers || "x-cg-demo-api-key" in headers) keyedDay.used += 1;
  let res: Response;
  try {
    res = await fetchOf(deps)(url, { headers, cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    throw new SourceError("upstream", "market data source unreachable");
  }
  if (res.status === 404) throw new SourceError("not_found", "not found at the data source");
  if (res.status === 429) throw new SourceError("rate_limited", "market data source is rate limiting");
  if (res.status === 401 || res.status === 403) throw new SourceError("not_configured", "market data source refused the request");
  if (!res.ok) throw new SourceError("upstream", `market data source answered ${res.status}`);
  return res.json().catch(() => {
    throw new SourceError("upstream", "market data source sent an unreadable answer");
  });
}

/** One flight per key and a short memory; a failure is never cached. */
const memoClears: (() => void)[] = [];
function memo<T>(ttlMs: number, max = 500) {
  const cache = new Map<string, { at: number; v: T }>();
  const flights = new Map<string, Promise<T>>();
  memoClears.push(() => (cache.clear(), flights.clear()));
  return (key: string, now: number, load: () => Promise<T>): Promise<T> => {
    const hit = cache.get(key);
    if (hit && now - hit.at < ttlMs) return Promise.resolve(hit.v);
    let f = flights.get(key);
    if (!f) {
      f = load()
        .then((v) => {
          if (cache.size >= max) cache.delete(cache.keys().next().value as string);
          cache.set(key, { at: now, v });
          return v;
        })
        .finally(() => flights.delete(key));
      flights.set(key, f);
    }
    return f;
  };
}

const onchainSource = (mode: string) => (mode === "keyless" ? "geckoterminal" : "coingecko");

// ---------------------------------------------------------------------------------------------------------------------
// ① Funding across venues

/**
 * CoinGecko does not send the funding interval (S0, 04.12.2026). It is each venue's standard, measured in S0 against
 * the venue's own API, and named on every row as an assumption. Hyperliquid and Phoenix pay hourly by protocol.
 */
export const FUNDING_VENUES = [
  { id: "binance_futures", name: "Binance", intervalHours: 8, intervalSource: "Binance standard 8 h (S0, fundingInfo, 04.12.2026)" },
  { id: "bybit", name: "Bybit", intervalHours: 8, intervalSource: "Bybit standard 8 h (S0, fundingIntervalHour, 04.12.2026)" },
  { id: "okex_swap", name: "OKX", intervalHours: 8, intervalSource: "OKX standard 8 h (S0, fundingTime − prevFundingTime, 04.12.2026)" },
  { id: "hyperliquid", name: "Hyperliquid", intervalHours: 1, intervalSource: "Hyperliquid pays every hour" },
] as const;

export interface FundingRow {
  venue: string;
  symbol: string | null;
  rate: Fact<FundingRate>;
  /** Fraction per hour. */
  perHour: Fact<number>;
  apr: Fact<number>;
  openInterestUsd: Fact<number>;
  /**
   * Where the row's rate is the venue's own figure, CoinGecko's figure for the same market, per hour, and whether the two
   * agree (within 5 %, or 0.00001 % per hour near zero). Shown next to the rate, never averaged.
   */
  crossCheck?: { coingeckoPerHour: Fact<number>; status: Agreement };
}

export interface FundingAcross {
  base: string;
  rows: FundingRow[];
  /** Highest minus lowest APR in percentage points. */
  spreadPts: Fact<number>;
  attribution: typeof ATTRIBUTION;
}

const exchangeMemo = memo<ReturnType<typeof parseExchangeTickers>>(60_000);
const phoenixMemo = memo<Fact<FundingRate>>(60_000);

function venueTickers(deps: Deps, id: string, name: string) {
  const { api } = endpoints(deps);
  return exchangeMemo(id, nowOf(deps), async () =>
    parseExchangeTickers(await getJson(deps, `${api.base}/derivatives/exchanges/${id}?include_tickers=unexpired`, api.headers), id, name),
  );
}

/** Phoenix (Solana perps) with its own figure: percent per hour (S0). */
function phoenixFunding(deps: Deps, base: string): Promise<Fact<FundingRate>> {
  return phoenixMemo(base, nowOf(deps), async () => {
    let res: Response;
    try {
      res = await fetchOf(deps)(`${PHOENIX_API}/v1/market/${encodeURIComponent(base)}/stats/latest`, { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch {
      return missing("phoenix", "Phoenix unreachable");
    }
    if (res.status === 404) return missing("phoenix", "Phoenix lists no market for this asset");
    if (!res.ok) return missing("phoenix", `Phoenix answered ${res.status}`);
    const j = (await res.json().catch(() => null)) as { current_funding_rate?: unknown; timestamp_ms?: unknown } | null;
    const pct = typeof j?.current_funding_rate === "number" ? j.current_funding_rate : null;
    const ms = Number(j?.timestamp_ms);
    return fromPhoenixPctPerHour(pct, Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString() : null);
  });
}

const hlMemo = memo<Map<string, number | null>>(60_000);

/**
 * Hyperliquid's own figure: `funding` in metaAndAssetCtxs is a fraction per hour. Measured 09.12.2026: CoinGecko sent 0 for
 * SOL while Hyperliquid's API sent −0.0000107 per hour, so the venue's own number is shown and CoinGecko's is the check.
 * Hyperliquid sends no time with it: asOf stays null ("time unknown"), never the fetch time.
 */
async function hyperliquidFunding(deps: Deps, base: string): Promise<Fact<FundingRate>> {
  let table: Map<string, number | null>;
  try {
    table = await hlMemo("all", nowOf(deps), async () => {
      const res = await fetchOf(deps)(HYPERLIQUID_API, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ type: "metaAndAssetCtxs" }),
        cache: "no-store",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) throw new SourceError("upstream", `Hyperliquid answered ${res.status}`);
      const j = (await res.json()) as [{ universe?: { name?: unknown }[] }, { funding?: unknown }[]];
      const names = j?.[0]?.universe ?? [];
      const ctxs = Array.isArray(j?.[1]) ? j[1] : [];
      const m = new Map<string, number | null>();
      names.forEach((u, i) => {
        if (typeof u?.name === "string") m.set(u.name.toUpperCase(), num(ctxs[i]?.funding));
      });
      return m;
    });
  } catch {
    return missing("hyperliquid", "Hyperliquid did not answer");
  }
  if (!table.has(base)) return missing("hyperliquid", `Hyperliquid lists no ${base} perpetual`);
  return fromVenueFraction("hyperliquid", table.get(base) ?? null, 1, null);
}

function rowOf(venue: string, symbol: string | null, rate: Fact<FundingRate>, oi: Fact<number>): FundingRow {
  const ph: Fact<number> = rate.value === null ? missing(rate.source, rate.reason ?? "no rate", rate.asOf) : fact(perHour(rate.value), rate.source, rate.asOf, rate.assumption);
  return { venue, symbol, rate, perHour: ph, apr: aprFact(rate), openInterestUsd: oi };
}

export async function fundingAcross(base: string, deps: Deps = {}): Promise<FundingAcross> {
  const b = base.toUpperCase();
  if (!(FUNDING_ASSETS as readonly string[]).includes(b)) throw new SourceError("not_found", `funding is shown for ${FUNDING_ASSETS.join(", ")} only`);
  const rows = await Promise.all(
    FUNDING_VENUES.map(async (v): Promise<FundingRow> => {
      let tickers: ReturnType<typeof parseExchangeTickers>;
      try {
        tickers = await venueTickers(deps, v.id, v.name);
      } catch (e) {
        const why = e instanceof SourceError ? e.message : "CoinGecko did not answer";
        return rowOf(v.name, null, missing("coingecko", why), missing("coingecko", why));
      }
      // The asset's perpetual with the most 24 h volume at that venue.
      const mine = tickers.filter((t) => (t.indexId ?? "").toUpperCase() === b);
      const pick = mine.sort((x, y) => (y.volume24hUsd.value ?? 0) - (x.volume24hUsd.value ?? 0))[0];
      if (!pick) return rowOf(v.name, null, missing("coingecko", `${v.name} lists no ${b} perpetual on CoinGecko`), missing("coingecko", "no market"));
      const interval = fact(v.intervalHours, "market-facts", null, v.intervalSource);
      return rowOf(v.name, pick.symbol, fundingRate(pick, interval), pick.openInterestUsd);
    }),
  );
  const hlAt = rows.findIndex((r) => r.venue === "Hyperliquid");
  const hlOwn = await hyperliquidFunding(deps, b);
  if (hlAt >= 0) {
    // Hyperliquid's own figure or a dash: CoinGecko's figure for this venue read 0 on 09.12.2026 while the venue paid
    // −0.00107 %/h, so it is shown only as the check, never in place of the venue's number.
    const cg = rows[hlAt]!;
    const own = rowOf("Hyperliquid", cg.symbol ?? `${b}-USD`, hlOwn, cg.openInterestUsd);
    own.crossCheck = { coingeckoPerHour: cg.perHour, status: compareNumbers(own.perHour, cg.perHour, 5, 1e-7).status };
    rows[hlAt] = own;
  }
  const phx = await phoenixFunding(deps, b);
  rows.push(rowOf("Phoenix (Solana)", phx.value ? `${b}-PERP` : null, phx, missing("phoenix", "not part of this view")));
  const aprs = rows.map((r) => r.apr.value).filter((v): v is number => v !== null);
  const spreadPts =
    aprs.length >= 2 ? fact(Math.max(...aprs) - Math.min(...aprs), "market-facts", null, `over ${aprs.length} venues`) : missing("market-facts", "fewer than two venues with a rate");
  return { base: b, rows, spreadPts, attribution: ATTRIBUTION };
}

// ---------------------------------------------------------------------------------------------------------------------
// ③ Chain radar and token second opinion, ④ practice capacity

const poolMemo = memo<PoolFacts[]>(120_000);
export type PoolList = "trending" | "new";

export function poolList(net: Net, list: PoolList, deps: Deps = {}): Promise<PoolFacts[]> {
  if (!NETS.includes(net)) return Promise.reject(new SourceError("not_found", "invalid network"));
  const { mode, onchain } = endpoints(deps);
  const path = list === "trending" ? `/networks/${net}/trending_pools?page=1` : `/networks/${net}/new_pools?page=1`;
  return poolMemo(`${net}:${list}`, nowOf(deps), async () => parsePools(await getJson(deps, `${onchain.base}${path}`, onchain.headers), net, onchainSource(mode)));
}

const megaMemo = memo<PoolFacts[]>(120_000);

/** All chains in one call (paid plan): pools sorted by 1 h activity with at least $10K liquidity. Null without a paid key. */
export function megafilter(nets: readonly Net[], deps: Deps = {}): Promise<PoolFacts[] | null> {
  const ep = endpoints(deps);
  if (!hasProOnchain(ep)) return Promise.resolve(null);
  const ok = nets.filter((n) => NETS.includes(n));
  const q = new URLSearchParams({ networks: ok.join(","), sort: "h1_trending", reserve_in_usd_min: "10000", page: "1" });
  return megaMemo(ok.join(","), nowOf(deps), async () => parseMegafilter(await getJson(deps, `${ep.onchain.base}/pools/megafilter?${q}`, ep.onchain.headers)));
}

/**
 * A pool the radar currently lists (trending, new or the cross-chain list). Second opinion, top traders and practice
 * capacity answer only for these: a request with a made-up address costs no upstream call, so the number of keyed
 * calls is bounded by the lists themselves (7 chains × 2 lists × 20 pools plus 20), not by what a caller sends.
 */
export async function listedPool(net: Net, pool: string, deps: Deps = {}): Promise<PoolFacts> {
  if (!NETS.includes(net) || !ADDRESS.test(pool)) throw new SourceError("not_found", "invalid pool");
  const lists = await Promise.allSettled([poolList(net, "trending", deps), poolList(net, "new", deps), megafilter(NETS, deps)]);
  for (const l of lists) {
    if (l.status !== "fulfilled" || !l.value) continue;
    const hit = l.value.find((p) => p.network === net && p.address === pool);
    if (hit) return hit;
  }
  // A list that failed may hold the pool: say what failed instead of "not listed".
  const failed = lists.find((l): l is PromiseRejectedResult => l.status === "rejected");
  if (failed) throw failed.reason;
  throw new SourceError("not_found", "pool is not in the current radar lists");
}

const tokenMemo = memo<TokenRiskFacts>(15 * 60_000);

/** Second opinion on the base token of a listed pool. */
export async function tokenFacts(net: Net, pool: string, deps: Deps = {}): Promise<TokenRiskFacts> {
  const p = await listedPool(net, pool, deps);
  const address = p.baseToken;
  if (!address || !ADDRESS.test(address)) throw new SourceError("not_found", "the source sent no base token for this pool");
  const { mode, onchain } = endpoints(deps);
  return tokenMemo(`${net}:${address}`, nowOf(deps), async () =>
    parseTokenInfo(await getJson(deps, `${onchain.base}/networks/${net}/tokens/${address}/info`, onchain.headers), onchainSource(mode)),
  );
}

const tradersMemo = memo<Fact<TopTrader[]>>(15 * 60_000);

/** Top traders of a listed pool's base token (paid plan, beta: tokens created after 1 Sep 2023 only). */
export async function topTraders(net: Net, pool: string, deps: Deps = {}): Promise<Fact<TopTrader[]>> {
  const ep = endpoints(deps);
  if (!hasProOnchain(ep)) return missing("coingecko", "needs a paid CoinGecko plan");
  const p = await listedPool(net, pool, deps);
  const address = p.baseToken;
  if (!address || !ADDRESS.test(address)) return missing("coingecko", "the source sent no base token for this pool");
  return tradersMemo(`${net}:${address}`, nowOf(deps), async () => {
    try {
      return parseTopTraders(await getJson(deps, `${ep.onchain.base}/networks/${net}/tokens/${address}/top_traders?traders=10&sort=realized_pnl_usd_desc`, ep.onchain.headers));
    } catch (e) {
      if (e instanceof SourceError && e.kind === "not_found") return missing("coingecko", "CoinGecko lists top traders only for tokens created after 1 Sep 2023");
      throw e;
    }
  });
}

export interface PracticeCapacity {
  capacityUsd: Fact<number>;
  liquidityUsd: Fact<number>;
  volume24hUsd: Fact<number>;
}

/** Practice capacity of a listed pool from the list's own liquidity and volume: no extra upstream call (src/practice.ts). */
export async function practiceCapacity(net: Net, pool: string, deps: Deps = {}): Promise<PracticeCapacity> {
  const p = await listedPool(net, pool, deps);
  return { capacityUsd: practiceCapacityUsd({ liquidityUsd: p.liquidityUsd, volume24hUsd: p.volume24hUsd }), liquidityUsd: p.liquidityUsd, volume24hUsd: p.volume24hUsd };
}

export function cgMode(deps: Deps = {}): "keyless" | "demo" | "pro" {
  return endpoints(deps).mode;
}

/** Test hook: reset the per-minute budget. */
export function resetBudgetForTests(): void {
  window = { start: 0, used: 0 };
  keyedDay = { day: -1, used: 0 };
  for (const c of memoClears) c();
}
