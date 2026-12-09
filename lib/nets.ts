// The chains of the radar, in GeckoTerminal's network ids. Solana is the default.
export const NETS = ["solana", "robinhood", "hyperevm", "base", "bsc", "arbitrum", "eth"] as const;
export type Net = (typeof NETS)[number];

export const NET_LABEL: Record<Net, string> = {
  solana: "Solana",
  robinhood: "Robinhood",
  hyperevm: "HyperEVM",
  base: "Base",
  bsc: "BSC",
  arbitrum: "Arbitrum",
  eth: "Ethereum",
};

export function isNet(v: string | null): v is Net {
  return v !== null && (NETS as readonly string[]).includes(v);
}
