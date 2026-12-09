# Test fixtures (S0)

Shortened real answers from the S0 measurement of 4 December 2026, taken with a measurement script that checked every file for keys before it was kept.

- **Run 1** (20:25 UTC, no key): `cg_derivatives*`, `binance_*`, `bybit_*`, `okx_*`, `hyperliquid_ctx`, `phoenix_*`
- **Run 2** (about 20:35 UTC, no key, GeckoTerminal): `cg_derivatives_page2`, `gt_*`
- **Run 3** (20:52 UTC, paid key on the Pro API): `cg_top_holders_bonk`, `cg_holders_chart_bonk`, `cg_top_traders_bonk_404`

**Shortened** means only the rows a test needs: SOL at the exchanges (plus BTC for Hyperliquid), 2 pools per list, 3 top holders, 3 holder-chart points, 3 hourly Phoenix points.

The files hold no key. The addresses in `cg_top_holders_bonk.json` are public on-chain addresses of BONK holders.
