import { useMemo, useState } from 'react';
import type { Pool } from '../lib/coingecko';
import { defaultFeeRate, fmtPct, fmtSignedPct, fmtSignedUsd, fmtUsd, planPosition } from '../lib/math';

function num(v: string | null | undefined): number {
  const n = parseFloat(v ?? '');
  return isFinite(n) ? n : 0;
}

export default function Compare({
  pools,
  selected,
  onToggle,
  onPlan,
}: {
  pools: Pool[];
  selected: Pool[];
  onToggle: (pool: Pool) => void;
  onPlan: (pool: Pool) => void;
}) {
  const [deposit, setDeposit] = useState(1000);
  const [days, setDays] = useState(30);
  const [priceMove, setPriceMove] = useState(20);
  const [query, setQuery] = useState('');

  const rows = useMemo(() => {
    return selected.map((p) => {
      const r = planPosition({
        depositUsd: deposit,
        holdingDays: days,
        feeRate: defaultFeeRate(p.dex?.id),
        priceMovePct: priceMove / 100,
        volume24hUsd: num(p.attributes.volume_usd.h24),
        tvlUsd: num(p.attributes.reserve_in_usd),
      });
      return { pool: p, result: r };
    });
  }, [selected, deposit, days, priceMove]);

  const bestNet = rows.length > 0 ? Math.max(...rows.map((r) => r.result.netUsd)) : 0;
  const q = query.trim().toLowerCase();
  const candidates = pools.filter((p) => {
    if (!q) return true;
    const hay = `${p.name} ${p.baseToken?.symbol ?? ''} ${p.quoteToken?.symbol ?? ''}`.toLowerCase();
    return hay.includes(q);
  });

  return (
    <div>
      <div className="card">
        <h3 style={{ fontSize: 16, marginBottom: 12 }}>Same plan, different pools</h3>
        <div className="grid-2">
          <div className="field">
            <label htmlFor="cmp-deposit">Deposit (USD)</label>
            <input
              id="cmp-deposit"
              type="number"
              min={0}
              step={100}
              value={deposit}
              onChange={(e) => setDeposit(Math.max(0, Number(e.target.value) || 0))}
            />
          </div>
          <div className="field">
            <label htmlFor="cmp-days">Holding period (days)</label>
            <input
              id="cmp-days"
              type="number"
              min={1}
              max={365}
              value={days}
              onChange={(e) => setDays(Math.max(1, Number(e.target.value) || 1))}
            />
          </div>
          <div className="field">
            <label htmlFor="cmp-move">Expected price move (%)</label>
            <input
              id="cmp-move"
              type="number"
              step={5}
              value={priceMove}
              onChange={(e) => setPriceMove(Number(e.target.value) || 0)}
            />
            <p className="hint">Applied to every pool. Fee rate uses each DEX default; open a pool in the planner to edit it.</p>
          </div>
        </div>

        {selected.length === 0 ? (
          <p className="empty">Pick up to 3 pools below to compare them side by side.</p>
        ) : (
          <div className="table-wrap">
            <table className="pool-table">
              <thead>
                <tr>
                  <th>Pool</th>
                  <th className="right">24h volume</th>
                  <th className="right">TVL</th>
                  <th className="right">Fee income</th>
                  <th className="right">IL loss</th>
                  <th className="right">Net outcome</th>
                  <th className="right">Fee APR</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ pool, result }) => (
                  <tr key={pool.address} onClick={() => onPlan(pool)}>
                    <td>
                      <span className="pair-name">{pool.name}</span>
                      <br />
                      <span className="pair-sub">{pool.dex?.name ?? pool.dex?.id}</span>
                    </td>
                    <td className="right num">{fmtUsd(num(pool.attributes.volume_usd.h24), 0)}</td>
                    <td className="right num">{fmtUsd(num(pool.attributes.reserve_in_usd), 0)}</td>
                    <td className="right num" style={{ color: 'var(--accent-dark)', fontWeight: 700 }}>
                      {fmtUsd(result.feeIncomeUsd)}
                    </td>
                    <td className="right num" style={{ color: 'var(--danger)', fontWeight: 700 }}>
                      −{fmtUsd(result.ilLossUsd)}
                    </td>
                    <td className={`right num ${result.netUsd >= 0 ? 'pos' : 'neg'}`}>
                      {fmtSignedUsd(result.netUsd)}
                      {result.netUsd === bestNet && rows.length > 1 ? ' ★' : ''}
                    </td>
                    <td className="right num">{fmtPct(result.feeAprPct, 1)}</td>
                    <td>
                      <button
                        className="btn secondary small"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggle(pool);
                        }}
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p style={{ fontSize: 12, color: 'var(--faint)', marginTop: 10 }}>
          Same deposit, same holding period, same price move for every pool. The ★ marks the best net
          outcome. IL is identical across pools at the same price move; what differs is fee income,
          which follows each pool's volume and TVL. Data by{' '}
          <a href="https://www.coingecko.com/" target="_blank" rel="noreferrer">
            CoinGecko
          </a>
          .
        </p>
      </div>

      <div className="card">
        <h3 style={{ fontSize: 16, marginBottom: 12 }}>Add pools to compare</h3>
        <div className="controls">
          <input
            className="search"
            type="search"
            placeholder="Search trending pools..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="chip-row">
          {candidates.slice(0, 24).map((p) => {
            const active = selected.some((s) => s.address === p.address);
            return (
              <button
                key={p.address}
                className={`chip${active ? ' active' : ''}`}
                onClick={() => onToggle(p)}
                disabled={!active && selected.length >= 3}
                title={`${p.name} · 24h vol ${fmtUsd(num(p.attributes.volume_usd.h24), 0)}`}
              >
                {p.name} · {p.dex?.name ?? ''}
              </button>
            );
          })}
        </div>
        <p style={{ fontSize: 12, color: 'var(--faint)', marginTop: 10 }}>
          {fmtSignedPct(priceMove / 100)} price move assumed for all pools. Pick from the current
          trending list; with an API key, top pools for any token can be added from the planner.
        </p>
      </div>
    </div>
  );
}
