"use client";

import { useEffect, useMemo, useState } from "react";

import type { FundingAcross, PracticeCapacity } from "@/lib/server";
import { NETS, NET_LABEL, type Net } from "@/lib/nets";
import { type Fact, type PoolFacts, type TokenRiskFacts, type TopTrader, holdingCashflowUsd } from "@/src";

// One page, four views. Every number is a Fact: value plus source plus the source's own time. A missing value is a
// dash with the reason on hover, never 0. Nothing here trades, signs or moves money.

type Load<T> = { state: "loading" } | { state: "error"; message: string } | { state: "ready"; data: T };

function useJson<T>(url: string | null): Load<T> {
  const [res, setRes] = useState<{ url: string; load: Load<T> } | null>(null);
  useEffect(() => {
    if (!url) return;
    let live = true;
    fetch(url)
      .then(async (r) => {
        const j = (await r.json().catch(() => null)) as (T & { message?: string }) | null;
        if (!live) return;
        if (!r.ok || j === null) setRes({ url, load: { state: "error", message: j?.message ?? `answered ${r.status}` } });
        else setRes({ url, load: { state: "ready", data: j } });
      })
      .catch(() => live && setRes({ url, load: { state: "error", message: "no answer" } }));
    return () => {
      live = false;
    };
  }, [url]);
  return res && res.url === url ? res.load : { state: "loading" };
}

const usd = (v: number) =>
  Math.abs(v) >= 1e9 ? `$${(v / 1e9).toFixed(2)}B` : Math.abs(v) >= 1e6 ? `$${(v / 1e6).toFixed(2)}M` : Math.abs(v) >= 1e3 ? `$${(v / 1e3).toFixed(1)}K` : `$${v.toFixed(2)}`;
const price = (v: number) => (v >= 1 ? `$${v.toLocaleString("en-US", { maximumFractionDigits: 4 })}` : `$${v.toPrecision(4)}`);
const pct = (v: number, d = 2) => `${v >= 0 ? "+" : ""}${v.toFixed(d)} %`;

function title(f: Fact<unknown>): string {
  const when = f.asOf ? new Date(f.asOf).toUTCString() : "time unknown";
  const parts = [`source: ${f.source}`, f.value === null ? `no value: ${f.reason ?? "unknown"}` : `as of ${when}`];
  if (f.assumption) parts.push(`assumption: ${f.assumption}`);
  return parts.join(" · ");
}

function V<T>({ f, show, tone }: { f: Fact<T>; show: (v: T) => string; tone?: (v: T) => "up" | "down" | undefined }) {
  if (f.value === null) return <span className="dash" title={title(f)}>—</span>;
  const t = tone?.(f.value);
  return (
    <span className={`val ${t ?? ""} ${f.assumption ? "assumed" : ""}`} title={title(f)}>
      {show(f.value)}
    </span>
  );
}

function Attribution() {
  return (
    <p className="attr">
      <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">
        Data by CoinGecko API
      </a>
    </p>
  );
}

function Status({ load }: { load: Load<unknown> }) {
  if (load.state === "loading") return <p className="muted">loading…</p>;
  if (load.state === "error") return <p className="muted">— {load.message}</p>;
  return null;
}

// ① Funding across venues -------------------------------------------------------------------------------------------

const ASSETS = ["SOL", "BTC", "ETH"] as const;

function FundingView({ base, setBase, load }: { base: string; setBase: (b: string) => void; load: Load<FundingAcross> }) {
  return (
    <section>
      <header>
        <h2>① Funding across venues</h2>
        <div className="chips">
          {ASSETS.map((a) => (
            <button key={a} className={a === base ? "on" : ""} onClick={() => setBase(a)}>
              {a}
            </button>
          ))}
        </div>
      </header>
      <Status load={load} />
      {load.state === "ready" && (
        <>
          <table>
            <thead>
              <tr>
                <th>Venue</th>
                <th>Market</th>
                <th>Rate / interval</th>
                <th>Per hour</th>
                <th>APR</th>
                <th>Open interest</th>
              </tr>
            </thead>
            <tbody>
              {load.data.rows.map((r) => (
                <tr key={r.venue}>
                  <td>{r.venue}</td>
                  <td className="mono">{r.symbol ?? "—"}</td>
                  <td>
                    <V f={r.rate} show={(x) => `${(x.perInterval * 100).toFixed(4)} % / ${x.intervalHours} h`} />
                  </td>
                  <td>
                    <V f={r.perHour} show={(x) => `${(x * 100).toFixed(5)} %`} />
                    {r.crossCheck && <Check c={r.crossCheck} />}
                  </td>
                  <td>
                    <V f={r.apr} show={(x) => pct(x)} tone={(x) => (x >= 0 ? "up" : "down")} />
                  </td>
                  <td>
                    <V f={r.openInterestUsd} show={usd} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted">
            Spread highest to lowest APR: <V f={load.data.spreadPts} show={(x) => `${x.toFixed(2)} pts`} />. Underlined values rest on an assumption
            (hover for it): CoinGecko does not send the funding interval, so the venue&apos;s standard interval is used. Hyperliquid and Phoenix
            show the venue&apos;s own figure; &quot;≠ CG&quot; marks where CoinGecko&apos;s figure for the same market differs.
          </p>
        </>
      )}
      <Attribution />
    </section>
  );
}

function Check({ c }: { c: NonNullable<FundingAcross["rows"][number]["crossCheck"]> }) {
  const cg = c.coingeckoPerHour.value === null ? `no value (${c.coingeckoPerHour.reason ?? "unknown"})` : `${(c.coingeckoPerHour.value * 100).toFixed(5)} % per hour`;
  const label = c.status === "same" ? "= CG" : c.status === "differs" ? "≠ CG" : "CG —";
  return (
    <span className={`check ${c.status}`} title={`Venue's own figure shown. CoinGecko for the same market: ${cg}. Status: ${c.status}.`}>
      {label}
    </span>
  );
}

// ② Before the trade ------------------------------------------------------------------------------------------------

function BeforeTrade({ load }: { load: Load<FundingAcross> }) {
  const [notional, setNotional] = useState(1000);
  const [side, setSide] = useState<"long" | "short">("long");
  const rows = load.state === "ready" ? load.data.rows.filter((r) => r.rate.value !== null) : [];
  const costs = rows.map((r) => ({
    venue: r.venue,
    h8: holdingCashflowUsd(notional, side, r.rate.value!, 8),
    h24: holdingCashflowUsd(notional, side, r.rate.value!, 24),
    why: `computed from the funding rate · ${title(r.rate)}`,
  }));
  const best = costs.length > 0 ? costs.reduce((a, b) => (b.h24 > a.h24 ? b : a)) : null;
  return (
    <section>
      <header>
        <h2>② Before the trade: cost of holding</h2>
        <div className="chips">
          {(["long", "short"] as const).map((s) => (
            <button key={s} className={s === side ? "on" : ""} onClick={() => setSide(s)}>
              {s}
            </button>
          ))}
          <label className="notional">
            $
            <input type="number" min={1} max={10_000_000} value={notional} onChange={(e) => setNotional(Math.max(1, Math.min(10_000_000, Number(e.target.value) || 1)))} />
          </label>
        </div>
      </header>
      <Status load={load} />
      {load.state === "ready" && (
        <>
          <table>
            <thead>
              <tr>
                <th>Venue</th>
                <th>8 h</th>
                <th>24 h</th>
              </tr>
            </thead>
            <tbody>
              {costs.map((c) => (
                <tr key={c.venue} className={best?.venue === c.venue ? "best" : ""}>
                  <td>{c.venue}</td>
                  <td className={c.h8 >= 0 ? "up" : "down"} title={c.why}>
                    {c.h8 >= 0 ? "+" : "−"}${Math.abs(c.h8).toFixed(2)}
                  </td>
                  <td className={c.h24 >= 0 ? "up" : "down"} title={c.why}>
                    {c.h24 >= 0 ? "+" : "−"}${Math.abs(c.h24).toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted">
            Funding paid (−) or received (+) at today&apos;s rate if it stayed constant; a perpetual also carries leverage and liquidation risk. Venues
            without a rate are left out. {best ? `Lowest cost for a ${side} now: ${best.venue}.` : ""} Practice only: nothing here places an order.
          </p>
        </>
      )}
      <Attribution />
    </section>
  );
}

// ③ Chain radar + second opinion, ④ practice capacity ---------------------------------------------------------------

type PoolsAnswer = { pools: PoolFacts[]; reason?: string; mode: string };

function Radar({ onPick, picked }: { onPick: (p: PoolFacts) => void; picked: PoolFacts | null }) {
  const [net, setNet] = useState<Net | "all">("solana");
  const [list, setList] = useState<"trending" | "new">("trending");
  const load = useJson<PoolsAnswer>(`/api/pools?net=${net}&list=${list}`);
  return (
    <section>
      <header>
        <h2>③ Chain radar</h2>
        <div className="chips">
          {NETS.map((n) => (
            <button key={n} className={n === net ? "on" : ""} onClick={() => setNet(n)}>
              {NET_LABEL[n]}
            </button>
          ))}
          <button className={net === "all" ? "on" : ""} onClick={() => setNet("all")}>
            All chains
          </button>
          <span className="sep" />
          {(["trending", "new"] as const).map((l) => (
            <button key={l} className={l === list ? "on" : ""} disabled={net === "all"} onClick={() => setList(l)}>
              {l}
            </button>
          ))}
        </div>
      </header>
      <Status load={load} />
      {load.state === "ready" && load.data.reason && <p className="muted">— {load.data.reason}</p>}
      {load.state === "ready" && load.data.pools.length > 0 && (
        <table className="pick">
          <thead>
            <tr>
              <th>Pool</th>
              <th>Chain</th>
              <th>Price</th>
              <th>24 h</th>
              <th>Liquidity</th>
              <th>Volume 24 h</th>
            </tr>
          </thead>
          <tbody>
            {load.data.pools.slice(0, 12).map((p) => (
              <tr key={`${p.network}:${p.address}`} className={picked?.address === p.address ? "best" : ""} onClick={() => onPick(p)}>
                <td>{p.name ?? <span className="mono">{p.address.slice(0, 8)}…</span>}</td>
                <td>{NET_LABEL[p.network as Net] ?? p.network}</td>
                <td>
                  <V f={p.priceUsd} show={price} />
                </td>
                <td>
                  <V f={p.priceChange24hPct} show={(x) => pct(x, 1)} tone={(x) => (x >= 0 ? "up" : "down")} />
                </td>
                <td>
                  <V f={p.liquidityUsd} show={usd} />
                </td>
                <td>
                  <V f={p.volume24hUsd} show={usd} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="muted">Pick a pool for its second opinion and practice capacity.</p>
      <Attribution />
    </section>
  );
}

const TRI = (v: string) => (v === "yes" ? "yes" : v === "no" ? "no" : "unknown");

function SecondOpinion({ pool }: { pool: PoolFacts }) {
  const token = pool.baseToken;
  const at = `net=${pool.network}&pool=${encodeURIComponent(pool.address)}`;
  const facts = useJson<{ facts: TokenRiskFacts }>(token ? `/api/token?${at}` : null);
  const traders = useJson<{ traders: Fact<TopTrader[]> }>(token ? `/api/traders?${at}` : null);
  const cap = useJson<PracticeCapacity>(`/api/capacity?net=${pool.network}&pool=${encodeURIComponent(pool.address)}`);
  return (
    <section>
      <header>
        <h2>
          Second opinion · {pool.name ?? pool.address.slice(0, 8)} <span className="muted">({NET_LABEL[pool.network as Net] ?? pool.network})</span>
        </h2>
      </header>
      {!token && <p className="muted">— the source sent no base token for this pool</p>}
      {token && <Status load={facts} />}
      {facts.state === "ready" && (
        <dl>
          <dt>Mint authority</dt>
          <dd>
            <V f={facts.data.facts.mintAuthority} show={TRI} tone={(v) => (v === "no" ? "up" : v === "yes" ? "down" : undefined)} />
          </dd>
          <dt>Freeze authority</dt>
          <dd>
            <V f={facts.data.facts.freezeAuthority} show={TRI} tone={(v) => (v === "no" ? "up" : v === "yes" ? "down" : undefined)} />
          </dd>
          <dt>Honeypot</dt>
          <dd>
            <V f={facts.data.facts.honeypot} show={TRI} tone={(v) => (v === "no" ? "up" : v === "yes" ? "down" : undefined)} />
          </dd>
          <dt>Top 10 holders</dt>
          <dd>
            <V f={facts.data.facts.top10Pct} show={(x) => `${x.toFixed(1)} %`} />
          </dd>
          <dt>Holders</dt>
          <dd>
            <V f={facts.data.facts.holders} show={(x) => x.toLocaleString("en-US")} />
          </dd>
          <dt>GT score</dt>
          <dd>
            <V f={facts.data.facts.gtScore} show={(x) => x.toFixed(1)} />
          </dd>
        </dl>
      )}
      {traders.state === "ready" && (
        <>
          <h3>Top traders by realized PnL</h3>
          {traders.data.traders.value === null ? (
            <p className="muted">— {traders.data.traders.reason}</p>
          ) : (
            <table>
              <tbody>
                {traders.data.traders.value.slice(0, 5).map((t) => (
                  <tr key={t.address}>
                    <td className="mono">{t.label ?? `${t.address.slice(0, 4)}…${t.address.slice(-4)}`}</td>
                    <td className={(t.realizedPnlUsd ?? 0) >= 0 ? "up" : "down"}>{t.realizedPnlUsd === null ? "—" : usd(t.realizedPnlUsd)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
      <h2 className="sub">④ Practice capacity</h2>
      <Status load={cap} />
      {cap.state === "ready" && (
        <dl>
          <dt>Largest practice order</dt>
          <dd>
            <V f={cap.data.capacityUsd} show={usd} />
          </dd>
          <dt>Pool liquidity</dt>
          <dd>
            <V f={cap.data.liquidityUsd} show={usd} />
          </dd>
          <dt>Volume 24 h</dt>
          <dd>
            <V f={cap.data.volume24hUsd} show={usd} />
          </dd>
        </dl>
      )}
      <p className="muted">Practice fills up to 1 % of pool liquidity; a pool that holds nothing gets no fill, so a thin pool cannot fake a big win.</p>
      <Attribution />
    </section>
  );
}

export default function Page() {
  const [base, setBase] = useState("SOL");
  const funding = useJson<FundingAcross>(`/api/funding?base=${base}`);
  const [picked, setPicked] = useState<PoolFacts | null>(null);
  const year = useMemo(() => new Date().getUTCFullYear(), []);
  return (
    <main>
      <h1>
        market-facts <span className="muted">· every number with its source and time</span>
      </h1>
      <p className="lead">
        A data layer for ChartRunner, a gamified trading app on Solana. Hover any market figure for its source, its own timestamp and any assumption. A dash means
        the source had no value; the reason is on hover. Real money is off: this page reads data and trades nothing.
      </p>
      <div className="grid">
        <FundingView base={base} setBase={setBase} load={funding} />
        <BeforeTrade load={funding} />
        <Radar onPick={setPicked} picked={picked} />
        {picked ? (
          <SecondOpinion key={`${picked.network}:${picked.address}`} pool={picked} />
        ) : (
          <section>
            <h2>Second opinion · ④ Practice capacity</h2>
            <p className="muted">Pick a pool in the chain radar.</p>
          </section>
        )}
      </div>
      <footer>
        <Attribution />
        <p className="muted">
          Funding of Phoenix from Phoenix&apos;s public API, of Hyperliquid from Hyperliquid&apos;s public info API. © {year} ChartRunner · MIT. Not financial advice.
        </p>
      </footer>
    </main>
  );
}
