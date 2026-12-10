import { useMemo, useState } from 'react';
import type { Pool } from '../lib/coingecko';
import { fmtSignedPct, fmtUsd } from '../lib/math';
import TokenIcon from './TokenIcon';

const DEX_FILTERS = ['all', 'raydium', 'orca', 'meteora', 'meteora-dlmm', 'pumpswap'] as const;

function num(v: string | null | undefined): number {
  const n = parseFloat(v ?? '');
  return isFinite(n) ? n : 0;
}

export default function PoolTable({
  pools,
  selectedAddress,
  onSelect,
}: {
  pools: Pool[];
  selectedAddress: string | null;
  onSelect: (pool: Pool) => void;
}) {
  const [dexFilter, setDexFilter] = useState<(typeof DEX_FILTERS)[number]>('all');
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return pools.filter((p) => {
      if (dexFilter !== 'all' && (p.dex?.id ?? '').toLowerCase() !== dexFilter) return false;
      if (q) {
        const hay = `${p.name} ${p.baseToken?.symbol ?? ''} ${p.quoteToken?.symbol ?? ''} ${p.baseToken?.name ?? ''} ${p.quoteToken?.name ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [pools, dexFilter, query]);

  return (
    <div>
      <div className="controls">
        <input
          className="search"
          type="search"
          placeholder="Search a token or pair, e.g. SOL, USDC, BONK..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search pools"
        />
        <div className="chip-row">
          {DEX_FILTERS.map((d) => (
            <button
              key={d}
              className={`chip${dexFilter === d ? ' active' : ''}`}
              onClick={() => setDexFilter(d)}
            >
              {d === 'all' ? 'All DEXes' : d}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <p className="empty">
          No pools match this filter in the current trending list. Try another DEX or search term.
        </p>
      ) : (
        <div className="table-wrap">
          <table className="pool-table">
            <thead>
              <tr>
                <th>Pool</th>
                <th>DEX</th>
                <th className="right">Price</th>
                <th className="right">24h</th>
                <th className="right">24h volume</th>
                <th className="right">TVL</th>
                <th className="right">24h txns</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => {
                const chg = num(p.attributes.price_change_percentage.h24) / 100;
                const txns = p.attributes.transactions?.h24;
                const txnCount = txns ? txns.buys + txns.sells : 0;
                return (
                  <tr
                    key={p.address}
                    className={selectedAddress === p.address ? 'selected' : ''}
                    onClick={() => onSelect(p)}
                  >
                    <td>
                      <div className="pair-cell">
                        <span className="token-icons">
                          <TokenIcon imageUrl={p.baseToken?.image_url} symbol={p.baseToken?.symbol} />
                          <TokenIcon imageUrl={p.quoteToken?.image_url} symbol={p.quoteToken?.symbol} />
                        </span>
                        <span>
                          <span className="pair-name">{p.name}</span>
                          <br />
                          <span className="pair-sub">
                            {p.baseToken?.symbol} / {p.quoteToken?.symbol}
                          </span>
                        </span>
                      </div>
                    </td>
                    <td>
                      <span className="dex-chip">{p.dex?.name ?? p.dex?.id ?? '—'}</span>
                    </td>
                    <td className="right num">${num(p.attributes.base_token_price_usd).toLocaleString('en-US', { maximumSignificantDigits: 6 })}</td>
                    <td className={`right num ${chg >= 0 ? 'pos' : 'neg'}`}>{fmtSignedPct(chg)}</td>
                    <td className="right num">{fmtUsd(num(p.attributes.volume_usd.h24), 0)}</td>
                    <td className="right num">{fmtUsd(num(p.attributes.reserve_in_usd), 0)}</td>
                    <td className="right num">{txnCount.toLocaleString('en-US')}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p style={{ fontSize: 12, color: 'var(--faint)', marginTop: 10 }}>
        Showing {filtered.length} of {pools.length} trending Solana pools. Pool data by{' '}
        <a href="https://www.coingecko.com/" target="_blank" rel="noreferrer">
          CoinGecko
        </a>
        . TVL is the pool reserve in USD. Click a pool to plan a position in it.
      </p>
    </div>
  );
}
