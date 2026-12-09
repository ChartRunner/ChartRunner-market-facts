// @chartrunner/market-facts: one data layer for every tradable market.
// Pure: no fetching, no environment, no app code. Callers fetch, this package parses, normalises and compares.

export * from "./fact";
export * from "./funding";
export * from "./basis";
export * from "./compare";
export * from "./practice";
export * from "./coingecko/endpoint";
export * from "./coingecko/parse";
