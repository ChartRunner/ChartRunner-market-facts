// Base URLs and headers for CoinGecko, keyed the same way as ChartRunner's own CoinGecko source (COINGECKO_API_KEY plus
// COINGECKO_KEY_TYPE "pro" or "demo"; demo and pro keys look alike, so an untyped key is a configuration error).
// The key travels only in a header, never in a URL, so it cannot end up in a log line or a fixture.
// Without a key the on-chain API answers 401/429 on api.coingecko.com (S0, 04.12.2026); GeckoTerminal serves it keyless.

export type CgMode = "keyless" | "demo" | "pro";

export interface CgEnv {
  COINGECKO_API_KEY?: string | undefined;
  COINGECKO_KEY_TYPE?: string | undefined;
}

export interface CgEndpoint {
  base: string;
  headers: Record<string, string>;
}

export interface CgEndpoints {
  mode: CgMode;
  /** /derivatives, /simple/price, … */
  api: CgEndpoint;
  /** /networks/{network}/… (GeckoTerminal paths). */
  onchain: CgEndpoint;
}

export class CgConfigError extends Error {}

export function cgEndpoints(env: CgEnv): CgEndpoints {
  const key = env.COINGECKO_API_KEY?.trim();
  if (!key) {
    return {
      mode: "keyless",
      api: { base: "https://api.coingecko.com/api/v3", headers: { accept: "application/json" } },
      onchain: { base: "https://api.geckoterminal.com/api/v2", headers: { accept: "application/json;version=20230302" } },
    };
  }
  // A key with spaces, line breaks or other control characters would make fetch throw an error that quotes it.
  if (!/^[\x21-\x7E]+$/.test(key)) throw new CgConfigError("COINGECKO_API_KEY contains characters a header cannot carry");
  const type = env.COINGECKO_KEY_TYPE?.trim();
  if (type === "pro") {
    const headers = { accept: "application/json", "x-cg-pro-api-key": key };
    return { mode: "pro", api: { base: "https://pro-api.coingecko.com/api/v3", headers }, onchain: { base: "https://pro-api.coingecko.com/api/v3/onchain", headers } };
  }
  if (type === "demo") {
    const headers = { accept: "application/json", "x-cg-demo-api-key": key };
    return { mode: "demo", api: { base: "https://api.coingecko.com/api/v3", headers }, onchain: { base: "https://api.coingecko.com/api/v3/onchain", headers } };
  }
  throw new CgConfigError("COINGECKO_API_KEY is set without COINGECKO_KEY_TYPE (pro or demo)");
}

/** Endpoints that need a paid plan (S0: Analyst/Pro answered 200, keyless 401/404). */
export function hasProOnchain(e: CgEndpoints): boolean {
  return e.mode === "pro";
}
