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

The app runs **keyless** on the public API (`https://api.coingecko.com/api/v3`),
but several onchain endpoints return 401 without a key. With the complimentary
Analyst key from the hackathon access form, the full endpoint set unlocks.

| Endpoint | Keyless | With key |
|---|---|---|
| `GET /onchain/networks/solana/trending_pools` | ✅ | ✅ |
| `GET /onchain/networks/solana/tokens/{address}` | ✅ | ✅ |
| `GET /simple/token_price/solana` | ✅ | ✅ |
| `GET /onchain/networks/solana/tokens/{address}/pools` | ❌ 401 | ✅ |
| `GET /onchain/networks/solana/pools/{address}` | ❌ 401 | ✅ |
| `GET /onchain/networks/solana/pools/{address}/ohlcv/{timeframe}` | ❌ 401 | ✅ |
| `GET /onchain/networks/solana/dexes` | ❌ 401 | ✅ |

Without a key the app still works end to end: the planner uses the observed
24h price move as the scenario, and price history shows a clear "needs API
key" state instead of fake data. With a key, price history loads from real
OHLCV and the scenario is pre-filled with the realised move over the holding
window.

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
it (see `src/lib/coingecko.ts`):

- **Trending pools** (`/onchain/networks/solana/trending_pools`, Solana
  network id `solana`) drive the Explore tab: pair, DEX, price, 24h change,
  24h volume, TVL (`reserve_in_usd`) and 24h transactions.
- **Token info** (`/onchain/networks/solana/tokens/{address}`) resolves token
  symbols and icons for wallet balances.
- **Simple prices** (`/simple/token_price/solana`) price wallet balances in
  USD, batched into one call per refresh.
- **Pool OHLCV** (`/onchain/networks/solana/pools/{address}/ohlcv/day`,
  key only) draws the 30-day price chart and pre-fills the scenario with the
  realised move.
- **Top pools for a token** (`/onchain/networks/solana/tokens/{address}/pools`,
  key only) is wired in the client for pool search by token; the Compare tab
  currently draws from the trending list keyless.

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

- Done: full app builds and runs; Explore, Planner, Compare and Wallet tabs
  verified in a real browser against the live keyless API (20 trending pools,
  planner math hand-checked, wallet modal shows Phantom + Solflare, search and
  DEX filters work). 6 screenshots in `screenshots/`.
- Not yet verified: the with-key paths (OHLCV chart, pool detail, top pools)
  — they are coded and guarded with a clear "needs API key" state, but no
  Analyst key exists yet to test them against.
- Still to do (after review): create the public GitHub repo, deploy the app,
  record the ≤3 min demo video, submit on Superteam Earn before
  Dec 15, 23:59 UTC.
- Needed: the complimentary Analyst API key (access form deadline Dec 12,
  23:59 UTC) to unlock and verify the keyed features.

## Tech

Vite + React + TypeScript, Recharts for the price chart, Solana wallet
adapter + web3.js. In dev, CoinGecko calls go through a same-origin Vite
proxy (`/cg-api`) so the browser never hits the API directly; in production
the app calls CoinGecko directly (the API allows CORS).

Not financial advice. Estimates assume current 24h volume holds.
