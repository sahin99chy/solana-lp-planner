# LP Planner · Solana

Plan a Solana liquidity position before you deposit: pick a Raydium, Orca or
Meteora pool and see fee income against impermanent loss, from real pool data.
Built for the **Long Tail: Trading & Financial Markets with CoinGecko Data**
track on Superteam Earn (Dec 1–15, 2026).

![Explore pools](screenshots/01-explore.png)
![Plan a position](screenshots/02-planner.png)

## What it does

- **Explore pools** — live trending Solana pools from CoinGecko, filterable by
  DEX (Raydium, Orca, Meteora, PumpSwap) and searchable by token or pair.
  Shows price, 24h change, 24h volume, TVL and 24h transactions.
- **Plan a position** — enter a deposit, holding period, LP fee rate and an
  expected price move. The planner shows fee income, impermanent loss, net
  outcome, fee APR and the break-even price move up and down. Every
  assumption sits next to the result.
- **Compare pools** — up to 3 pools side by side with the same deposit,
  holding period and price move. The best net outcome is starred.
- **My wallet** — connect Phantom or Solflare and see SOL + SPL token
  balances, priced live from CoinGecko. Read-only: the app never asks you to
  sign anything.

## Run it

```bash
npm install
cp .env.example .env   # optional: add your CoinGecko API key (see below)
npm run dev            # http://localhost:5173
npm run build          # production build into dist/
```

Node 20+ and npm required. No other setup.

## CoinGecko API key (optional, recommended)

The app runs **keyless** (prices from the public API, pool data from
GeckoTerminal — see the table below). With the complimentary Analyst key from
the hackathon access form, every call routes through the CoinGecko Pro API.

| Endpoint | Keyless | With key |
|---|---|---|
| `GET /onchain/networks/solana/trending_pools` | ✅ via GeckoTerminal | ✅ via Pro API |
| `GET /onchain/networks/solana/tokens/{address}` | ✅ via GeckoTerminal | ✅ via Pro API |
| `GET /simple/token_price/solana` | ✅ public API | ✅ via Pro API |
| `GET /onchain/networks/solana/tokens/{address}/pools` | ✅ via GeckoTerminal | ✅ via Pro API |
| `GET /onchain/networks/solana/pools/{address}` | ✅ via GeckoTerminal | ✅ via Pro API |
| `GET /onchain/networks/solana/pools/{address}/ohlcv/{timeframe}` | ✅ via GeckoTerminal | ✅ via Pro API |
| `GET /onchain/networks/solana/dexes` | ✅ via GeckoTerminal | ✅ via Pro API |

Why two hosts? CoinGecko's v3 Onchain endpoints return 401 to browser-origin
requests without a key (verified Dec 10, 2026: the same request gets 200 from
curl with no `Origin` header and 401 with one). A browser always sends
`Origin` on cross-origin fetches, so the keyless build cannot call those
endpoints directly. It calls GeckoTerminal instead — CoinGecko's own onchain
data service, same pool index and response shape, no key, and it answers
browser requests. With the Analyst key, every call goes through the CoinGecko
Pro API. Prices always come from CoinGecko (`/simple/token_price`), keyless
or keyed.

With a key, the scenario is pre-filled with the realised move over the holding
window from real OHLCV; keyless, the planner uses the observed 24h move as
the scenario. Nothing is mocked: every number comes from a live API.

Set the key in `.env` (never commit `.env`):

```bash
VITE_COINGECKO_API_KEY=your_key_here
# Analyst keys are Pro-style keys; the default base is the Pro API.
# For a free Demo key instead, also set:
# VITE_COINGECKO_API_BASE=https://api.coingecko.com/api/v3
```

The client caches aggressively (pools 60s, prices 30s, OHLCV 5 min) so the demo
never hits rate limits.

## How CoinGecko API is used

CoinGecko is the data core of the product; every number on screen comes from
it (see `src/lib/coingecko.ts`). Keyless, onchain endpoints are served by
GeckoTerminal (CoinGecko's onchain data service) because CoinGecko's v3
Onchain endpoints reject browser-origin requests without a key; keyed, all of
them run on the CoinGecko Pro API. Simple prices always run on CoinGecko.

- **Trending pools** (`/onchain/networks/solana/trending_pools`, Solana
  network id `solana`) drive the Explore tab: pair, DEX, price, 24h change,
  24h volume, TVL (`reserve_in_usd`) and 24h transactions.
- **Token info** (`/onchain/networks/solana/tokens/{address}`) resolves token
  symbols and icons for wallet balances.
- **Simple prices** (`/simple/token_price/solana`) price wallet balances in
  USD, batched into one call per refresh.
- **Pool OHLCV** (`/onchain/networks/solana/pools/{address}/ohlcv/day`)
  draws the 30-day price chart and pre-fills the scenario with the realised
  move (keyless: GeckoTerminal; keyed: CoinGecko Pro API).
- **Top pools for a token** (`/onchain/networks/solana/tokens/{address}/pools`)
  is wired in the client for pool search by token; the Compare tab currently
  draws from the trending list.

Data is attributed wherever it is shown, per the CoinGecko attribution guide:
"Pool and price data by CoinGecko" in the footer and under each data view.

## How Solana is used

- **Wallet connect** via `@solana/wallet-adapter-react` (Phantom, Solflare).
  The app only reads the wallet; no transaction is ever built or signed.
- **Onchain reads** via `@solana/web3.js` against the public mainnet RPC:
  SOL balance and SPL token accounts (`getParsedTokenAccountsByOwner`), so
  the wallet tab shows real onchain balances, not exchange data.
- **Onchain pool data** — every pool shown is a real Solana DEX pool
  (Raydium, Orca, Meteora, PumpSwap) with live TVL and volume from CoinGecko's
  onchain index.
- Deep links: `?tab=planner&pool=<address>` opens a plan for a specific pool.

## The math (auditable, in `src/lib/math.ts`)

- Fee income = 24h volume × fee rate × holding days × (deposit / TVL).
  Assumes volume stays at its current 24h level.
- Impermanent loss = 2·√r / (1 + r) − 1, where r is the price ratio
  (new price / old price). Standard constant-product formula.
- Net outcome = fee income − IL loss. Break-even moves are solved by
  bisection: the price move at which IL exactly equals fee income.
- Fee APR = (fee income / deposit) × (365 / holding days).
- Default fee rates: Raydium 0.25%, Orca 0.30%, Meteora 0.25% (dynamic in
  reality; the UI says so), PumpSwap 0.25%. All editable.
- The scenario price move is pre-filled from the observed 24h move and
  capped at +300% / −90% so memecoin moves stay readable; the observed value
  is always shown next to the input.

What is NOT counted: extra rewards, airdrops, Meteora dynamic-fee spikes,
slippage and gas. The assumptions box on every plan says this.

## Status (Dec 10, 2026)

- Done: full app builds and runs; public repo
  [sahin99chy/solana-lp-planner](https://github.com/sahin99chy/solana-lp-planner)
  and live deployment at
  [sahin99chy.github.io/solana-lp-planner](https://sahin99chy.github.io/solana-lp-planner/).
  Explore, Planner, Compare and Wallet tabs verified in a real browser
  (20 trending pools, planner math hand-checked, wallet modal shows Phantom +
  Solflare, search and DEX filters work). 6 screenshots in `screenshots/`.
- Keyless fix (Dec 10): the first live keyless build showed a 401 on trending
  pools — CoinGecko's v3 Onchain endpoints reject browser-origin requests
  without a key. Keyless onchain calls now go to GeckoTerminal (same data,
  same shape); keyed calls still use the CoinGecko Pro API.
- Keyed paths verified Dec 10 against the live Pro API with the Analyst key:
  pool detail, token top pools, OHLCV and DEX list all return real data.
- Still to do: record the ≤3 min demo video, submit on Superteam Earn before
  Dec 15, 23:59 UTC.

## Tech

Vite + React + TypeScript, Recharts for the price chart, Solana wallet
adapter + web3.js. In dev, CoinGecko calls go through a same-origin Vite
proxy (`/cg-api`) so the browser never hits the API directly; in production
the app calls CoinGecko directly for prices and GeckoTerminal for onchain pool
data when keyless (both allow CORS), and the CoinGecko Pro API for everything
when a key is set.

Not financial advice. Estimates assume current 24h volume holds.
