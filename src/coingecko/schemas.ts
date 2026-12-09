// Response shapes as measured in S0 (04.12.2026). Only the fields we use; everything else passes through unchecked.
// Numbers often arrive as strings: they are parsed by `num`, never coerced silently.

import { z } from "../zod";

const numOrStr = z.union([z.number(), z.string()]).nullable().optional();

/** One row of GET /derivatives. */
export const DerivativeRow = z.looseObject({
  market: z.string(),
  symbol: z.string(),
  index_id: z.string().nullable().optional(),
  exchange_id: z.string().nullable().optional(),
  contract_type: z.string().nullable().optional(),
  price: numOrStr,
  index: numOrStr,
  basis: numOrStr,
  funding_rate: numOrStr,
  open_interest: numOrStr,
  volume_24h: numOrStr,
  last_traded_at: numOrStr,
  expired_at: numOrStr,
});
export const DerivativesList = z.array(DerivativeRow);

/** One ticker of GET /derivatives/exchanges/{id}?include_tickers=unexpired. */
export const ExchangeTicker = z.looseObject({
  symbol: z.string(),
  base: z.string().nullable().optional(),
  contract_type: z.string().nullable().optional(),
  last: numOrStr,
  index: numOrStr,
  index_basis_percentage: numOrStr,
  funding_rate: numOrStr,
  open_interest_usd: numOrStr,
  converted_volume: z.looseObject({ usd: numOrStr }).nullable().optional(),
  last_traded: numOrStr,
  expired_at: numOrStr,
});
export const ExchangeWithTickers = z.looseObject({ name: z.string().optional(), tickers: z.array(ExchangeTicker) });

/** GET /networks/{n}/tokens/{addr}/info (GeckoTerminal keyless, or CoinGecko onchain with a key). */
export const TokenInfo = z.looseObject({
  data: z.looseObject({
    id: z.string().optional(),
    attributes: z.looseObject({
      address: z.string().optional(),
      gt_score: numOrStr,
      holders: z
        .looseObject({
          count: numOrStr,
          distribution_percentage: z.record(z.string(), numOrStr).nullable().optional(),
          last_updated: z.string().nullable().optional(),
        })
        .nullable()
        .optional(),
      mint_authority: z.string().nullable().optional(),
      freeze_authority: z.string().nullable().optional(),
      is_honeypot: z.union([z.boolean(), z.string()]).nullable().optional(),
    }),
  }),
});

/** GET /networks/{n}/trending_pools and /new_pools. */
export const PoolList = z.looseObject({
  data: z.array(
    z.looseObject({
      id: z.string(),
      attributes: z.looseObject({
        address: z.string(),
        name: z.string().optional(),
        pool_created_at: z.string().nullable().optional(),
        reserve_in_usd: numOrStr,
        volume_usd: z.looseObject({ h24: numOrStr }).nullable().optional(),
        base_token_price_usd: numOrStr,
        price_change_percentage: z.looseObject({ h24: numOrStr }).nullable().optional(),
      }),
      relationships: z
        .looseObject({
          base_token: z.looseObject({ data: z.looseObject({ id: z.string() }).nullable().optional() }).optional(),
          network: z.looseObject({ data: z.looseObject({ id: z.string() }).nullable().optional() }).optional(),
        })
        .optional(),
    }),
  ),
});

/** GET /onchain/networks/{n}/tokens/{addr}/top_traders (paid plan, beta). */
export const TopTraders = z.looseObject({
  data: z.looseObject({
    attributes: z.looseObject({
      traders: z.array(
        z.looseObject({
          address: z.string(),
          label: z.string().nullable().optional(),
          realized_pnl_usd: numOrStr,
          unrealized_pnl_usd: numOrStr,
          total_buy_usd: numOrStr,
          total_sell_usd: numOrStr,
          explorer_url: z.string().nullable().optional(),
        }),
      ),
    }),
  }),
});

/** GET /onchain/networks/{n}/tokens/{addr}/top_holders (paid plan). */
export const TopHolders = z.looseObject({
  data: z.looseObject({
    attributes: z.looseObject({
      last_updated_at: z.string().nullable().optional(),
      holders: z.array(z.looseObject({ rank: z.number(), address: z.string(), percentage: numOrStr, value: numOrStr })),
    }),
  }),
});

/** GET /onchain/networks/{n}/tokens/{addr}/holders_chart (paid plan): [isoTime, count] pairs. */
export const HoldersChart = z.looseObject({
  data: z.looseObject({
    attributes: z.looseObject({ token_holders_list: z.array(z.tuple([z.string(), z.number()])) }),
  }),
});
