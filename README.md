# market-facts

**Market facts for traders, every number with its source and its time.** Funding across venues, the cost of holding a perp before you open it, a radar over 7 chains, a second opinion on a token and a practice limit that a thin pool cannot fake. Built on CoinGecko data for [ChartRunner](https://chartrunner.xyz), a gamified trading app on Solana.

- **Live demo (no login):** https://market-facts.vercel.app
- **Video (≤ 3 min):** link added with the submission

> Data by [CoinGecko API](https://www.coingecko.com/en/api). Nothing here trades, signs or moves money.

## Built from 1 December 2026

ChartRunner existed before the hackathon. market-facts is a new, clearly separate feature, written from 1 December 2026 on:

- `src/`: a pure data layer (no fetching, no environment). Every value is a `Fact`: `{ value | null, source, asOf, reason?, assumption? }`.
- `lib/` and `app/api/`: the server side that calls CoinGecko and Phoenix, with a 60 s cache and an upstream budget.
- `app/page.tsx`: the demo page with the four views.

Inside ChartRunner the same package drives the market picker, the radar chain menu, the funding tab and the order ticket behind a feature switch. That integration lives in ChartRunner's private app repository; this repository holds the feature itself and a stand-alone demo.

## The four views

| | View | What it answers |
|---|---|---|
| ① | Funding across venues | What does a SOL, BTC or ETH perpetual pay per hour at Binance, Bybit, OKX, Hyperliquid and Phoenix, and how far apart are they? |
| ② | Before the trade | What will holding a long or short of $X cost over 8 h and 24 h at today's rate, and where is it cheapest? |
| ③ | Chain radar + second opinion | Which pools are trending or new on Solana, Robinhood Chain, HyperEVM, Base, BSC, Arbitrum and Ethereum? For a pool's token: mint and freeze authority, honeypot, top-10 share, holders, GT score, top traders. |
| ④ | Practice capacity | How large can a practice order on this pool be? |

## How Coingecko API is used

| View | Endpoint | Plan |
|---|---|---|
| ① ② Funding, hold costs | `GET /derivatives/exchanges/{id}?include_tickers=unexpired` for `binance_futures`, `bybit`, `okex_swap`, `hyperliquid` (Hyperliquid as cross-check of the venue's own API) | public / Demo |
| ③ Chain radar | `GET /onchain/networks/{network}/trending_pools`, `/new_pools` | keyless (GeckoTerminal) / Demo |
| ③ All chains at once | `GET /onchain/pools/megafilter?networks=…&sort=h1_trending&reserve_in_usd_min=10000` | Pro |
| ③ Second opinion | `GET /onchain/networks/{network}/tokens/{address}/info` | keyless / Demo |
| ③ Top traders | `GET /onchain/networks/{network}/tokens/{address}/top_traders` | Pro |
| ④ Practice capacity | `GET /onchain/networks/{network}/pools/{pool}` (reserve, 24 h volume) | keyless / Demo |

- **Key handling:** the key is read on the server only and sent in the `x-cg-demo-api-key` or `x-cg-pro-api-key` header, never in a URL, a log line or the page (`src/coingecko/endpoint.ts`, test "the key travels in a header"). Without a key the on-chain calls go to the public GeckoTerminal API.
- **Budget:** answers are cached 60 s per key with one request in flight; at most 25 upstream calls per minute per server instance (the Demo plan allows 30). Past that the view shows a dash marked "busy", never an old or invented number.
- **Paid features without a paid key** (top traders, all chains) show a dash with "needs a paid CoinGecko plan".

## How Solana is used

- **Solana is the default chain** of the radar. Pool reserve and 24 h volume of Solana pools from CoinGecko's on-chain data set the practice capacity in ④.
- **Phoenix**, a perpetuals exchange on Solana, is the reference venue for funding: its public `stats/latest` rate (percent per hour) is compared with the rates of the centralised venues from CoinGecko in ① and ②.
- **Token second opinion on Solana mints**: mint authority, freeze authority and top-10 share are SPL-token facts read from CoinGecko's on-chain data. In ChartRunner they are held against ChartRunner's own on-chain radar for the same mint.
- No transaction is built or signed by this feature. ChartRunner's real-money trading is switched off; everything runs as practice.

## Are the numbers right, and is the risk handled?

- **Source and time on every number.** Hover any value for its source, the source's own timestamp and any assumption. `asOf` is never the fetch time.
- **A dash rather than a number.** A missing value is `null` with a reason, shown as "—". No `|| 0`, no fallback that looks like a measurement (`src/fact.ts`).
- **The venue's own number where CoinGecko disagrees.** On 9 Dec 2026 CoinGecko reported Hyperliquid's SOL funding as 0 while Hyperliquid's own API reported −0.00107 % per hour. Hyperliquid's row now shows the venue's figure and marks "≠ CG" with CoinGecko's value on hover; Phoenix likewise comes from Phoenix.
- **Funding units are normalised and tested.** CoinGecko sends `funding_rate` in percent per venue interval and does not send the interval; Phoenix sends percent per hour. Both are converted to a fraction per hour (`src/funding.ts`). The 8 h interval of Binance, Bybit and OKX comes from each venue's own API (measured 4 Dec 2026) and is shown as an assumption (dotted underline).
- **Tests against real answers.** `fixtures/s0/` holds shortened real responses from that measurement; the tests check the conversions against the venues' own figures.
- **Disagreement is shown, not resolved.** Two sources for the same field are compared as `same`, `differs`, `only_one` or `none`; "unknown" never counts as agreement, and an "unknown" honeypot is shown as unknown, not as safe.
- **Practice cannot be gamed by thin pools.** A practice order fills up to 1 % of pool liquidity, else 1 % of 24 h volume, else not at all (`src/practice.ts`).
- **Perpetuals carry leverage and liquidation risk.** The hold-cost view says so and places no order.
- **No leaked keys.** Every push runs gitleaks over the whole history and a forbidden list (`scripts/forbidden.sh`).

## Screenshots

Live demo, 9 December 2026, 15:42 UTC (real data, Pro key).

![Funding across venues and the cost of holding](docs/screenshots/1-funding-and-hold-costs.png)

![Solana chain radar with second opinion, top traders and practice capacity](docs/screenshots/2-solana-radar-second-opinion.png)

![Base chain radar: EVM token without mint/freeze data shows a dash](docs/screenshots/3-base-radar-practice-capacity.png)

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

MIT. Data by CoinGecko API, used under CoinGecko's terms; Phoenix funding from Phoenix's public API.
