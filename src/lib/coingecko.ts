// CoinGecko API client for the LP Planner.
//
// Two modes:
//   - With a key (VITE_COINGECKO_API_KEY): the full endpoint set on the
//     CoinGecko Pro API (https://pro-api.coingecko.com/api/v3). Set
//     VITE_COINGECKO_API_BASE to override the base URL.
//   - Keyless: prices come from the public CoinGecko API
//     (https://api.coingecko.com/api/v3), which answers browser calls.
//     Onchain pool data (trending pools, pool detail, token top pools,
//     OHLCV, DEX list) does NOT: CoinGecko's v3 Onchain endpoints return
//     401 to browser-origin requests without a key (a curl with no Origin
//     header gets 200; the same request with
//     Origin: https://sahin99chy.github.io gets 401 — verified Dec 10,
//     2026). A browser always sends Origin on cross-origin fetches, so
//     there is no client-side way around it. Keyless onchain calls
//     therefore go to GeckoTerminal
//     (https://api.geckoterminal.com/api/v2), CoinGecko's own onchain data
//     service: same pool index, same JSON:API response shape, no key,
//     and it answers browser-origin requests. In dev the onchain calls go
//     through the Vite proxy instead (server-to-server, no Origin), so
//     they hit the public CoinGecko API directly, exactly as before.
//
//     Path difference (verified Dec 10, 2026): GeckoTerminal's API has NO
//     `/onchain/` segment — its endpoints live at
//     `/networks/{network}/...`, while CoinGecko v3 Onchain endpoints live
//     at `/onchain/networks/{network}/...`. Sending the CoinGecko path to
//     GeckoTerminal returns 404 (the live site hit exactly this on Dec 10).
//     `cgFetch` strips the leading `/onchain` when the base is
//     GeckoTerminal, so every onchain call site keeps the CoinGecko path.
//
// The Analyst key from the hackathon access form is a Pro-style key, so it
// goes on the pro base with the x-cg-pro-api-key header. A free Demo key
// goes on the public base with x-cg-demo-api-key. Both are auto-detected
// from the base URL. The key is never baked into a public build.

const PUBLIC_BASE = 'https://api.coingecko.com/api/v3';
const PRO_BASE = 'https://pro-api.coingecko.com/api/v3';
const GECKO_TERMINAL_BASE = 'https://api.geckoterminal.com/api/v2';

export type ApiMode = 'keyless' | 'key';

export function getApiMode(): ApiMode {
  return import.meta.env.VITE_COINGECKO_API_KEY ? 'key' : 'keyless';
}

/** The CoinGecko base URL the key (if any) belongs to. */
function resolveKeyBase(): string {
  const override = import.meta.env.VITE_COINGECKO_API_BASE as string | undefined;
  if (override) return override.replace(/\/$/, '');
  return getApiMode() === 'key' ? PRO_BASE : PUBLIC_BASE;
}

export function getApiBase(): string {
  // In dev, calls go through the Vite proxy (/cg-api) so the browser never
  // has to reach CoinGecko directly. In production, call CoinGecko directly.
  if (import.meta.env.DEV) return '/cg-api';
  return resolveKeyBase();
}

/** Base URL for onchain pool calls. Keyed builds use the CoinGecko Pro API;
 *  keyless production builds use GeckoTerminal (see the header note); dev
 *  uses the Vite proxy so the browser never calls CoinGecko directly. */
export function getOnchainBase(): string {
  if (import.meta.env.DEV) return '/cg-api';
  return getApiMode() === 'key' ? resolveKeyBase() : GECKO_TERMINAL_BASE;
}

function getApiKeyHeader(): Record<string, string> {
  const key = import.meta.env.VITE_COINGECKO_API_KEY as string | undefined;
  if (!key) return {};
  const base = resolveKeyBase();
  const header = base.includes('pro-api') ? 'x-cg-pro-api-key' : 'x-cg-demo-api-key';
  return { [header]: key };
}

// ---------------------------------------------------------------- types

export interface PriceChange {
  m5: string;
  m15: string;
  m30: string;
  h1: string;
  h6: string;
  h24: string;
}

export interface VolumeUsd {
  m5: string;
  m15: string;
  m30: string;
  h1: string;
  h6: string;
  h24: string;
}

export interface PoolAttributes {
  address: string;
  name: string;
  base_token_price_usd: string;
  quote_token_price_usd: string;
  base_token_price_native_currency: string;
  quote_token_price_native_currency: string;
  base_token_price_quote_token: string;
  quote_token_price_base_token: string;
  pool_created_at: string;
  fdv_usd: string | null;
  market_cap_usd: string | null;
  price_change_percentage: PriceChange;
  volume_usd: VolumeUsd;
  reserve_in_usd: string;
  transactions: Record<'m5' | 'm15' | 'm30' | 'h1' | 'h6' | 'h24', { buys: number; sells: number; buyers: number; sellers: number; unique_traders?: number }>;
}

export interface TokenInfo {
  id: string;
  address: string;
  name: string;
  symbol: string;
  decimals: number;
  image_url: string | null;
  coingecko_coin_id: string | null;
}

export interface DexInfo {
  id: string;
  name: string;
  image_url: string | null;
}

export interface Pool {
  id: string;
  address: string;
  name: string;
  attributes: PoolAttributes;
  baseToken: TokenInfo | null;
  quoteToken: TokenInfo | null;
  dex: DexInfo | null;
}

export interface OhlcvPoint {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

// ---------------------------------------------------------------- errors

export class NeedsApiKeyError extends Error {
  constructor(endpoint: string, source = 'CoinGecko') {
    super(`This endpoint needs a ${source} API key: ${endpoint}`);
    this.name = 'NeedsApiKeyError';
  }
}

export class RateLimitError extends Error {
  constructor() {
    super('CoinGecko rate limit hit. Cached data is shown; try again in a minute.');
    this.name = 'RateLimitError';
  }
}

// ---------------------------------------------------------------- cache

interface CacheEntry {
  ts: number;
  data: unknown;
}

const memoryCache = new Map<string, CacheEntry>();

function cacheGet<T>(key: string, ttlMs: number): T | null {
  const entry = memoryCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.ts > ttlMs) {
    memoryCache.delete(key);
    return null;
  }
  return entry.data as T;
}

function cacheSet(key: string, data: unknown) {
  memoryCache.set(key, { ts: Date.now(), data });
}

// ---------------------------------------------------------------- fetch

async function cgFetch<T>(path: string, ttlMs = 60_000, base?: string): Promise<T> {
  const resolvedBase = base ?? getApiBase();
  // GeckoTerminal has no `/onchain/` segment in its paths (see header
  // note); strip it so the CoinGecko-shaped call sites work unchanged.
  const effectivePath =
    resolvedBase === GECKO_TERMINAL_BASE && path.startsWith('/onchain/')
      ? path.slice('/onchain'.length)
      : path;
  const url = `${resolvedBase}${effectivePath}`;
  const label = resolvedBase.includes('geckoterminal.com') ? 'GeckoTerminal' : 'CoinGecko';
  const cached = cacheGet<T>(url, ttlMs);
  if (cached) return cached;
  const res = await fetch(url, { headers: { accept: 'application/json', ...getApiKeyHeader() } });
  if (res.status === 401 || res.status === 403) {
    throw new NeedsApiKeyError(effectivePath, label);
  }
  if (res.status === 429) {
    throw new RateLimitError();
  }
  if (!res.ok) {
    throw new Error(`${label} request failed (${res.status}): ${effectivePath}`);
  }
  const json = (await res.json()) as T;
  cacheSet(url, json);
  return json;
}

// ---------------------------------------------------------------- parsing

interface RawPool {
  id: string;
  type: string;
  attributes: PoolAttributes;
  relationships: {
    base_token: { data: { id: string; type: string } };
    quote_token: { data: { id: string; type: string } };
    dex: { data: { id: string; type: string } };
  };
}

interface RawToken {
  id: string;
  type: string;
  attributes: {
    address: string;
    name: string;
    symbol: string;
    decimals: number;
    image_url: string | null;
    coingecko_coin_id: string | null;
  };
}

interface RawDex {
  id: string;
  type: string;
  attributes: { name: string; image_url: string | null };
}

interface PoolListResponse {
  data: RawPool[];
  included?: Array<RawToken | RawDex>;
}

function parsePool(raw: RawPool, included: Array<RawToken | RawDex> = []): Pool {
  const find = (id: string) => included.find((i) => i.id === id);
  const baseRaw = find(raw.relationships.base_token.data.id) as RawToken | undefined;
  const quoteRaw = find(raw.relationships.quote_token.data.id) as RawToken | undefined;
  const dexRaw = find(raw.relationships.dex.data.id) as RawDex | undefined;
  const toToken = (t?: RawToken): TokenInfo | null =>
    t
      ? {
          id: t.id,
          address: t.attributes.address,
          name: t.attributes.name,
          symbol: t.attributes.symbol,
          decimals: t.attributes.decimals,
          image_url: t.attributes.image_url,
          coingecko_coin_id: t.attributes.coingecko_coin_id,
        }
      : null;
  return {
    id: raw.id,
    address: raw.attributes.address,
    name: raw.attributes.name,
    attributes: raw.attributes,
    baseToken: toToken(baseRaw),
    quoteToken: toToken(quoteRaw),
    dex: dexRaw ? { id: dexRaw.id, name: dexRaw.attributes.name, image_url: dexRaw.attributes.image_url } : null,
  };
}

// ---------------------------------------------------------------- endpoints

/** Trending pools on Solana. Keyless: GeckoTerminal. Keyed: CoinGecko Pro API.
 *  Returns the top trending pools. */
export async function getTrendingPools(): Promise<Pool[]> {
  const res = await cgFetch<PoolListResponse>(
    '/onchain/networks/solana/trending_pools?include=base_token,quote_token,dex',
    60_000,
    getOnchainBase(),
  );
  return res.data.map((p) => parsePool(p, res.included ?? []));
}

/** Token info by mint address. Keyless: GeckoTerminal. Keyed: CoinGecko Pro API. */
export async function getToken(address: string): Promise<TokenInfo> {
  const res = await cgFetch<{ data: RawToken }>(`/onchain/networks/solana/tokens/${address}`, 300_000, getOnchainBase());
  const a = res.data.attributes;
  return {
    id: res.data.id,
    address: a.address,
    name: a.name,
    symbol: a.symbol,
    decimals: a.decimals,
    image_url: a.image_url,
    coingecko_coin_id: a.coingecko_coin_id,
  };
}

/** Top pools for a token, sorted by 24h volume. Keyless: GeckoTerminal. Keyed: CoinGecko Pro API. */
export async function getTokenPools(address: string, page = 1): Promise<Pool[]> {
  const res = await cgFetch<PoolListResponse>(
    `/onchain/networks/solana/tokens/${address}/pools?include=base_token,quote_token,dex&sort=h24_volume_usd_desc&page=${page}`,
    60_000,
    getOnchainBase(),
  );
  return res.data.map((p) => parsePool(p, res.included ?? []));
}

/** Single pool detail. Keyless: GeckoTerminal. Keyed: CoinGecko Pro API. */
export async function getPool(address: string): Promise<Pool> {
  const res = await cgFetch<{ data: RawPool; included?: Array<RawToken | RawDex> }>(
    `/onchain/networks/solana/pools/${address}?include=base_token,quote_token,dex`,
    60_000,
    getOnchainBase(),
  );
  return parsePool(res.data, res.included ?? []);
}

/** OHLCV history for a pool. Keyless: GeckoTerminal. Keyed: CoinGecko Pro API. */
export async function getPoolOhlcv(
  address: string,
  timeframe: 'day' | 'hour' | 'minute' = 'day',
  aggregate = 1,
  limit = 30,
): Promise<OhlcvPoint[]> {
  const res = await cgFetch<{
    data: { attributes: { ohlcv_list: Array<[number, number, number, number, number, number]> } };
  }>(
    `/onchain/networks/solana/pools/${address}/ohlcv/${timeframe}?aggregate=${aggregate}&limit=${limit}&currency=usd`,
    300_000,
    getOnchainBase(),
  );
  return res.data.attributes.ohlcv_list.map(([timestamp, open, high, low, close, volume]) => ({
    timestamp,
    open,
    high,
    low,
    close,
    volume,
  }));
}

/** USD prices for token mint addresses, batched in one call. Works keyless. */
export async function getSimplePrices(addresses: string[]): Promise<Record<string, number>> {
  if (addresses.length === 0) return {};
  const query = addresses.join(',');
  const res = await cgFetch<Record<string, { usd: number }>>(
    `/simple/token_price/solana?contract_addresses=${encodeURIComponent(query)}&vs_currencies=usd`,
    30_000,
  );
  const out: Record<string, number> = {};
  for (const [addr, v] of Object.entries(res)) out[addr] = v.usd;
  return out;
}

/** DEX list on Solana. Keyless: GeckoTerminal. Keyed: CoinGecko Pro API. */
export async function getDexes(): Promise<DexInfo[]> {
  const res = await cgFetch<{ data: RawDex[] }>('/onchain/networks/solana/dexes', 600_000, getOnchainBase());
  return res.data.map((d) => ({ id: d.id, name: d.attributes.name, image_url: d.attributes.image_url }));
}
