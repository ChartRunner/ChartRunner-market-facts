// CoinGecko / GeckoTerminal responses turned into Facts. Pure functions; fetching lives with the caller.
// Every value keeps the source's own time. A field CoinGecko leaves out stays null with a reason.

import { type Fact, fact, isoFromUnixSeconds, missing, num } from "../fact";
import { type FundingRate, fromCoinGeckoPct } from "../funding";
import { DerivativesList, ExchangeWithTickers, HoldersChart, PoolList, TokenInfo, TopHolders, TopTraders } from "./schemas";

export interface PerpTicker {
  /** CoinGecko's market name, e.g. "Binance (Futures)". */
  market: string;
  exchangeId: string | null;
  symbol: string;
  /** Base asset as CoinGecko indexes it, e.g. "SOL". */
  indexId: string | null;
  price: Fact<number>;
  index: Fact<number>;
  /** Raw CoinGecko funding_rate: percent per venue interval. Use fundingRate() with an interval from another source. */
  fundingPct: Fact<number>;
  /** CoinGecko's own basis figure, for comparison only (S0: not reproducible from price and index). */
  basisReported: Fact<number>;
  openInterestUsd: Fact<number>;
  volume24hUsd: Fact<number>;
}

function f(v: unknown, asOf: string | null, what: string): Fact<number> {
  const n = num(v);
  return n === null ? missing("coingecko", `CoinGecko sent no ${what}`, asOf) : fact(n, "coingecko", asOf);
}

/** GET /derivatives (one page). Only perpetuals that have not expired. */
export function parseDerivatives(json: unknown): PerpTicker[] {
  const rows = DerivativesList.parse(json);
  return rows
    .filter((r) => r.contract_type === "perpetual" && (r.expired_at === null || r.expired_at === undefined))
    .map((r) => {
      const asOf = isoFromUnixSeconds(r.last_traded_at);
      return {
        market: r.market,
        exchangeId: r.exchange_id ?? null,
        symbol: r.symbol,
        indexId: r.index_id ?? null,
        price: f(r.price, asOf, "price"),
        index: f(r.index, asOf, "index price"),
        fundingPct: f(r.funding_rate, asOf, "funding rate"),
        basisReported: f(r.basis, asOf, "basis"),
        openInterestUsd: f(r.open_interest, asOf, "open interest"),
        volume24hUsd: f(r.volume_24h, asOf, "24h volume"),
      };
    });
}

/** GET /derivatives/exchanges/{id}?include_tickers=unexpired: the complete list for one venue. */
export function parseExchangeTickers(json: unknown, exchangeId: string, market: string): PerpTicker[] {
  const ex = ExchangeWithTickers.parse(json);
  return ex.tickers
    .filter((t) => t.contract_type === "perpetual" && (t.expired_at === null || t.expired_at === undefined))
    .map((t) => {
      const asOf = isoFromUnixSeconds(t.last_traded);
      return {
        market,
        exchangeId,
        symbol: t.symbol,
        indexId: t.base ?? null,
        price: f(t.last, asOf, "price"),
        index: f(t.index, asOf, "index price"),
        fundingPct: f(t.funding_rate, asOf, "funding rate"),
        basisReported: f(t.index_basis_percentage, asOf, "basis"),
        openInterestUsd: f(t.open_interest_usd, asOf, "open interest"),
        volume24hUsd: f(t.converted_volume?.usd, asOf, "24h volume"),
      };
    });
}

/** The ticker's funding as a rate, given the venue's interval from another source (CoinGecko does not send it). */
export function fundingRate(t: PerpTicker, intervalHours: Fact<number>): Fact<FundingRate> {
  return fromCoinGeckoPct(t.fundingPct.value, intervalHours, t.fundingPct.asOf);
}

export type Tristate = "yes" | "no" | "unknown";

export interface TokenRiskFacts {
  gtScore: Fact<number>;
  holders: Fact<number>;
  /** Percent of supply held by the top 10 holders. */
  top10Pct: Fact<number>;
  mintAuthority: Fact<Tristate>;
  freezeAuthority: Fact<Tristate>;
  /** "unknown" is a real answer from the source and is shown as unknown, never as safe. */
  honeypot: Fact<Tristate>;
}

function tristate(v: unknown): Tristate {
  if (v === true || v === "yes" || v === "true") return "yes";
  if (v === false || v === "no" || v === "false") return "no";
  return "unknown";
}

/**
 * Token info. `source` is "geckoterminal" without a key, "coingecko" with one. The holder figures carry their own
 * `last_updated`; the other fields have no time in the response, so their asOf is null (shown as "time unknown").
 */
export function parseTokenInfo(json: unknown, source: "geckoterminal" | "coingecko"): TokenRiskFacts {
  const a = TokenInfo.parse(json).data.attributes;
  const holdersAt = a.holders?.last_updated ?? null;
  const count = num(a.holders?.count);
  const top10 = num(a.holders?.distribution_percentage?.["top_10"]);
  const status = (v: unknown, what: string): Fact<Tristate> =>
    v === null || v === undefined ? missing(source, `no ${what} in the response`) : fact(tristate(v), source, null);
  const gt = num(a.gt_score);
  return {
    gtScore: gt === null ? missing(source, "no GT score") : fact(gt, source, null),
    holders: count === null ? missing(source, "no holder count", holdersAt) : fact(count, source, holdersAt),
    top10Pct: top10 === null ? missing(source, "no top-10 share", holdersAt) : fact(top10, source, holdersAt),
    mintAuthority: status(a.mint_authority, "mint authority"),
    freezeAuthority: status(a.freeze_authority, "freeze authority"),
    honeypot: status(a.is_honeypot, "honeypot check"),
  };
}

export interface PoolFacts {
  network: string;
  address: string;
  name: string | null;
  createdAt: string | null;
  /** The pool's base token address (from `relationships.base_token`, id "<network>_<address>"); null when not sent. */
  baseToken: string | null;
  liquidityUsd: Fact<number>;
  volume24hUsd: Fact<number>;
  priceUsd: Fact<number>;
  priceChange24hPct: Fact<number>;
}

function idAfter(prefix: string, id: string | undefined): string | null {
  return id && id.startsWith(`${prefix}_`) ? id.slice(prefix.length + 1) : null;
}

/**
 * Trending or new pools of one network. The list carries no per-pool timestamp, so asOf stays null; the fetch time is
 * not a data time and is shown separately by the caller ("listed at").
 */
export function parsePools(json: unknown, network: string | null, source: "geckoterminal" | "coingecko"): PoolFacts[] {
  return PoolList.parse(json).data.map((p) => {
    const a = p.attributes;
    // A list across chains (megafilter) names each pool's network in its relationships.
    const net = network ?? p.relationships?.network?.data?.id ?? p.id.slice(0, Math.max(0, p.id.lastIndexOf("_")));
    const n = (v: unknown, what: string): Fact<number> => {
      const x = num(v);
      return x === null ? missing(source, `no ${what}`) : fact(x, source, null);
    };
    return {
      network: net,
      address: a.address,
      name: a.name ?? null,
      createdAt: a.pool_created_at ?? null,
      baseToken: idAfter(net, p.relationships?.base_token?.data?.id),
      liquidityUsd: n(a.reserve_in_usd, "pool liquidity"),
      volume24hUsd: n(a.volume_usd?.h24, "24h volume"),
      priceUsd: n(a.base_token_price_usd, "price"),
      priceChange24hPct: n(a.price_change_percentage?.h24, "24h change"),
    };
  });
}

export interface HolderShare {
  rank: number;
  address: string;
  pct: number | null;
}

/** Top holders (paid plan). */
export function parseTopHolders(json: unknown): { asOf: string | null; holders: HolderShare[] } {
  const a = TopHolders.parse(json).data.attributes;
  return { asOf: a.last_updated_at ?? null, holders: a.holders.map((h) => ({ rank: h.rank, address: h.address, pct: num(h.percentage) })) };
}

/**
 * Change of the holder count over the chart (paid plan; S0: about 7 days, irregular spacing).
 * Percent change from the first to the last point, with the last point's time.
 */
export function holdersTrendPct(json: unknown): Fact<number> {
  const pts = HoldersChart.parse(json).data.attributes.token_holders_list;
  if (pts.length < 2) return missing("coingecko", "fewer than two holder points");
  const [t0, c0] = pts[0]!;
  const [t1, c1] = pts[pts.length - 1]!;
  if (c0 <= 0) return missing("coingecko", "first holder count not positive", t1);
  return fact(((c1 - c0) / c0) * 100, "coingecko", t1, `from ${t0} to ${t1}`);
}

export interface TopTrader {
  address: string;
  label: string | null;
  realizedPnlUsd: number | null;
  unrealizedPnlUsd: number | null;
  boughtUsd: number | null;
  soldUsd: number | null;
  explorerUrl: string | null;
}

/** Top traders of a token (paid plan, beta). The response carries no time: asOf null ("time unknown"). */
export function parseTopTraders(json: unknown): Fact<TopTrader[]> {
  const rows = TopTraders.parse(json).data.attributes.traders.map((t) => ({
    address: t.address,
    label: t.label ?? null,
    realizedPnlUsd: num(t.realized_pnl_usd),
    unrealizedPnlUsd: num(t.unrealized_pnl_usd),
    boughtUsd: num(t.total_buy_usd),
    soldUsd: num(t.total_sell_usd),
    explorerUrl: t.explorer_url ?? null,
  }));
  return rows.length === 0 ? missing("coingecko", "CoinGecko lists no traders for this token") : fact(rows, "coingecko", null);
}

/** GET /onchain/pools/megafilter (paid plan): pools of several networks in one list; each row names its network. */
export function parseMegafilter(json: unknown): PoolFacts[] {
  return parsePools(json, null, "coingecko");
}
