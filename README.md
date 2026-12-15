# market-facts

**Market facts for traders, every number with its source and its time.** Four views: funding across venues, the cost of holding a perp before you open it, a radar over 7 chains with a second opinion on each pool's token, and a practice limit that a thin pool cannot fake. Built on CoinGecko data for [ChartRunner](https://chartrunner.xyz), a gamified trading app on Solana.

Built for the Superteam × CoinGecko **Long Tail** hackathon, track _Trading_.

- **Live demo (no login):** https://market-facts.vercel.app
- **Video (≤ 3 min):** https://www.youtube.com/watch?v=P5IVj0hUx6s

> Data by [CoinGecko API](https://www.coingecko.com/en/api). Nothing here trades, signs or moves money.

## Built from 1 December 2026

ChartRunner existed before the hackathon. market-facts is a new, clearly separate feature, written from 1 December 2026 on. This repository's history starts on 9 December 2026: the work began inside ChartRunner's private app and was copied out as one piece; the measurement fixtures in `fixtures/s0/` are dated 4 December 2026.

- `src/`: a pure data layer (no fetching, no environment). Every value is a `Fact`: `{ value | null, source, asOf, reason?, assumption? }`.
- `lib/` and `app/api/`: the server side that calls CoinGecko, Hyperliquid and Phoenix, with caches, an upstream budget, a daily cap on keyed calls and an emergency brake.
- `app/page.tsx`: the demo page with the four views.

Inside ChartRunner the same package drives the market picker, the radar chain menu, the funding tab and the order ticket behind the feature switch `market_facts`, which is on in ChartRunner's production (app.chartrunner.xyz) since 9 December 2026. The OKX and Bybit chips in the market picker followed with ChartRunner's release of 14 December 2026 and are live too. Since ChartRunner's release of 15 December 2026 the picker's Spot tab also has a chain choice with DEX chips (the top pools per chain from CoinGecko's `/onchain/networks/{network}/pools`, grouped by the most common DEXes, one chart per pool). That integration lives in ChartRunner's private app repository; this repository holds the feature itself and a stand-alone demo.

## The four views

| | View | What it answers |
|---|---|---|
| ① | Funding across venues | What does a SOL, BTC or ETH perpetual pay per hour at Binance, Bybit, OKX, Hyperliquid and Phoenix, and how far apart are they? |
| ② | Before the trade | What will holding a long or short of $X cost over 8 h and 24 h at today's rate, and where is it cheapest? |
| ③ | Chain radar + second opinion | Which pools are trending or new on Solana, Robinhood Chain, HyperEVM, Base, BSC, Arbitrum and Ethereum? For a pool's token: mint and freeze authority, honeypot, top-10 share, holders, GT score, top traders. |
| ④ | Practice capacity | How large can a practice order on this pool be? |

## How Coingecko API is used

| View | Endpoint (as called in `lib/server.ts`) | Plan |
|---|---|---|
| ① ② Funding, hold costs (SOL, BTC, ETH) | `GET /derivatives/exchanges/{id}?include_tickers=unexpired` for `binance_futures`, `bybit`, `okex_swap`, `hyperliquid` (Hyperliquid as cross-check of the venue's own API) | public / Demo |
| ③ Chain radar | `GET /onchain/networks/{network}/trending_pools?page=1`, `/new_pools?page=1` | keyless (GeckoTerminal) / Demo |
| ③ All chains at once | `GET /onchain/pools/megafilter?networks=…&sort=h1_trending&reserve_in_usd_min=10000&page=1` | Pro |
| ③ Second opinion | `GET /onchain/networks/{network}/tokens/{address}/info` | keyless / Demo |
| ③ Top traders | `GET /onchain/networks/{network}/tokens/{address}/top_traders?traders=10&sort=realized_pnl_usd_desc` | Pro |
| ④ Practice capacity | no extra call: reserve and 24 h volume of the pool as listed in ③ (`listedPool` in `lib/server.ts`) | – |

- **Key handling:** the key is read on the server only and sent in the `x-cg-demo-api-key` or `x-cg-pro-api-key` header, never in a URL, a log line or the page (`src/coingecko/endpoint.ts`, test "the key travels in a header"). Without a key the on-chain calls go to the public GeckoTerminal API.
- **Only listed pools:** second opinion, top traders and practice capacity answer only for a pool that the radar lists at that moment (trending, new or the cross-chain list). Any other address is refused without a call for that address (only the radar lists are fetched: the chain's trending and new pools, plus the cross-chain list with a Pro key, cached 120 s), so what a caller sends cannot drive up the number of keyed calls (`listedPool` in `lib/server.ts`).
- **Budget:** funding answers are cached 60 s, radar lists 120 s, second opinion and top traders 15 min, each with one request in flight; at most 25 CoinGecko/GeckoTerminal calls per minute per server instance (CoinGecko's Demo plan allows 30; Hyperliquid and Phoenix are cached 60 s and not counted). Past that the view shows a dash with "upstream budget for this minute is used up" (HTTP 503 for radar, second opinion, top traders and capacity; in the funding table the affected venue row shows the dash), never an invented number. Every value carries the source's own time where the source sends one.
- **Daily cap and emergency brake:** each server instance makes at most 2,000 calls with the key per UTC day; past that it answers from the keyless public endpoints until the next day. `MARKET_FACTS_KEYLESS=1` switches the key path off on the next call (on Vercel after a redeploy, since environment changes apply to new deployments); paid views then show their dash. Both are checked when a request picks its endpoints, so parallel requests can pass the cap by the calls in flight; tests "daily keyed cap" and "emergency brake".
- **Paid features without a paid key** (top traders, all chains) show a dash with "needs a paid CoinGecko plan".

## How Solana is used

- **Solana is the default chain** of the radar. Pool reserve and 24 h volume of Solana pools from CoinGecko's on-chain data set the practice capacity in ④.
- **Phoenix**, a perpetuals exchange on Solana, is shown next to the centralised venues in ① and ② with its own public `stats/latest` rate (percent per hour).
- **Token second opinion on Solana mints**: mint authority, freeze authority and top-10 share are SPL-token facts read from CoinGecko's on-chain data. Inside ChartRunner (private app) they are also held against ChartRunner's own on-chain radar; that comparison is not part of this repository.
- No transaction is built or signed by this feature. ChartRunner's real-money trading has been switched off since 15 November 2026; everything runs as practice.

## Are the numbers right, and is the risk handled?

- **Source and time on every number.** Hover any price, rate, cost or pool figure for its source, the source's own timestamp and any assumption. `asOf` is never the fetch time.
- **A dash rather than a number.** A missing value is `null` with a reason, shown as "—". No `|| 0`, no fallback that looks like a measurement (`src/fact.ts`).
- **The venue's own number where CoinGecko disagrees.** CoinGecko's funding figure for Hyperliquid can differ from Hyperliquid's own (seen in the live demo on 9 Dec 2026; no raw response kept). Hyperliquid's row now shows the venue's figure and marks "≠ CG" with CoinGecko's value on hover; if Hyperliquid does not answer, the row is a dash, not CoinGecko's figure. Phoenix likewise comes from Phoenix. (Recorded in `lib/server.ts` and reproduced in a test.)
- **Funding units are normalised and tested.** CoinGecko sends `funding_rate` in percent per venue interval and does not send the interval; Phoenix sends percent per hour. Both are converted to a fraction per hour (`src/funding.ts`). The 8 h interval of Binance, Bybit and OKX was read from each venue's own API on 4 Dec 2026 (SOL at all three venues, BTC and ETH at Bybit; the SOL responses are kept in `fixtures/s0/`) and is fixed in the code as an assumption (dotted underline). Other perpetuals can settle on a different interval, so the funding view serves only SOL, BTC and ETH instead of risking a rate in the wrong unit.
- **Tests against real answers.** `fixtures/s0/` holds shortened real responses from that measurement; the tests check the conversions against Binance's, Hyperliquid's and Phoenix's own figures.
- **Disagreement is shown, not resolved.** Two sources for the same field are compared as `same`, `differs`, `only_one` or `none`; "unknown" never counts as agreement, and an "unknown" honeypot is shown as unknown, not as safe.
- **Practice cannot be gamed by thin pools.** A practice order fills up to 1 % of pool liquidity; a pool that holds nothing gets no fill, whatever its volume. A market without any pool, and a listed pool whose liquidity the source does not send, fall back to 1 % of 24 h volume (`src/practice.ts`).
- **Perpetuals carry leverage and liquidation risk.** The hold-cost view says so and places no order.
- **No leaked keys.** Every push to `main` and every pull request runs gitleaks over the whole history and a forbidden list over files and commit messages (`scripts/forbidden.sh`, with a self-test that proves it fails on known bad content). A key that a header cannot carry is refused before the first call is made, and the error answer never quotes it.

## Screenshots

Live demo, 9 December 2026, 15:42 UTC (real data, Pro key), taken before the review fixes of the same day; the practice note under ④ now reads differently.

![Funding across venues and the cost of holding](docs/screenshots/1-funding-and-hold-costs.png)

![Solana chain radar with second opinion, top traders and practice capacity](docs/screenshots/2-solana-radar-second-opinion.png)

![Base chain radar: EVM token without mint/freeze data shows a dash](docs/screenshots/3-base-radar-practice-capacity.png)

## Inside ChartRunner

The views in ChartRunner's production app (app.chartrunner.xyz), taken on 14 December 2026 between 20:09 and
20:16 UTC as a guest without login, build `V0.1.0+9a9f513d` (shown in the footer). All values are live from that
moment. Token names on the radar are whatever was launching or trading then, not picks; one token picture that showed
a person's face is pixelated.

**① Funding across venues** (Terminal → Funding): one market, every venue's rate per hour and per year, and the spread
between the highest and the lowest.

![ChartRunner Terminal: Funding · all venues · SOL](docs/inside-chartrunner/a-funding-across-venues.jpg)

**② Before the trade** (order ticket, practice mode, default values, no order sent): what holding the position for
8 h and 24 h costs at today's rate, and where it is cheapest.

![ChartRunner order ticket: Before the trade · Funding](docs/inside-chartrunner/d-before-the-trade.jpg)

**③ Chain radar** (Radar → chain menu): Solana plus Robinhood Chain, HyperEVM, Base, BNB Chain, Arbitrum and
Ethereum. Outside Solana the board shows new, trending and the hour's most active pools, with practice instead of buy.

![ChartRunner Radar: chain menu with 7 chains](docs/inside-chartrunner/b1-radar-chain-menu.jpg)

![ChartRunner Radar on Base: New pools, Trending, Most active](docs/inside-chartrunner/b2-radar-base-board.jpg)

**③ Second opinion and top traders** (Radar → token → Safety): ChartRunner's own reading next to CoinGecko's, a dash
where a source sends nothing, and the top traders by realised PnL.

![ChartRunner token page: Second opinion · CoinGecko and Top traders](docs/inside-chartrunner/c-second-opinion-top-traders.jpg)

④ Practice capacity is not pictured here; see the demo screenshots above.

**Market picker with OKX and Bybit** (Terminal → market picker): the perps tab lists Phoenix, Binance, OKX, Bybit and
Hyperliquid side by side; an OKX or Bybit market opens with its own candles. Production build `V0.1.0+b857f17b`,
taken on 14 December 2026 at about 22:27 UTC as a guest. Prices and candles for these two chips come from OKX's and
Bybit's public market data, not from CoinGecko.

![ChartRunner market picker: Markets, Phoenix, Binance, OKX, Bybit, Hyperliquid, Movers](docs/inside-chartrunner/okx-bybit-picker.jpg)

![ChartRunner Terminal: SOL-PERP on OKX with its candles](docs/inside-chartrunner/okx-bybit-okx.jpg)

**Spot DEX chips** (market picker → Spot): pick a chain, then a DEX; the list shows that chain's top pools by 24 h
volume, each with its own chart. Production build `V0.1.0+104fda5c`, 15 December 2026, 09:06 UTC, HyperEVM with
the chips Project, Nest, Ramses, HyperSwap and Movers.

![ChartRunner market picker, Spot: HyperEVM with DEX chips and its top pools](docs/inside-chartrunner/dex-chips-hype.jpg)

## Setup

```bash
git clone https://github.com/ChartRunner/ChartRunner-market-facts && cd ChartRunner-market-facts
pnpm install
cp .env.example .env.local   # optional: COINGECKO_API_KEY and COINGECKO_KEY_TYPE (demo or pro)
pnpm dev                     # http://localhost:3000
pnpm test                    # unit tests, no network
```

Node 22 or newer, pnpm 11. Without a key the demo runs on public endpoints.

## Licence

MIT. Data by CoinGecko API, used under CoinGecko's terms; Phoenix funding from Phoenix's public API; Hyperliquid funding from Hyperliquid's public info API.
