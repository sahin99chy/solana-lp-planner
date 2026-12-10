import { useEffect, useMemo, useState } from 'react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  NeedsApiKeyError,
  getApiMode,
  getPoolOhlcv,
  type OhlcvPoint,
  type Pool,
} from '../lib/coingecko';
import { defaultFeeRate, fmtPct, fmtSignedPct, fmtSignedUsd, fmtUsd, planPosition } from '../lib/math';
import TokenIcon from './TokenIcon';

const DAY_OPTIONS = [7, 14, 30, 90];

/** Keep the scenario move in a sane range: memecoin 24h moves of +3000%
 *  make the planner unreadable. The observed value is still shown next
 *  to the input. */
function clampMove(m: number): number {
  return Math.max(-90, Math.min(300, m));
}

function breakEvenLabel(
  value: number | null,
  feeIncomeUsd: number,
  depositUsd: number,
  side: 'up' | 'down',
): string {
  if (depositUsd <= 0 || feeIncomeUsd <= 0) return '0%';
  if (feeIncomeUsd >= depositUsd) return 'Any move';
  if (value == null) return side === 'up' ? 'Beyond +300%' : 'Beyond −75%';
  return side === 'up' ? `+${value.toFixed(1)}%` : `−${value.toFixed(1)}%`;
}

function num(v: string | null | undefined): number {
  const n = parseFloat(v ?? '');
  return isFinite(n) ? n : 0;
}

function ChangeLadder({ pool }: { pool: Pool }) {
  const c = pool.attributes.price_change_percentage;
  const rows: Array<[string, number]> = [
    ['5 min', num(c.m5)],
    ['15 min', num(c.m15)],
    ['30 min', num(c.m30)],
    ['1 hour', num(c.h1)],
    ['6 hours', num(c.h6)],
    ['24 hours', num(c.h24)],
  ];
  const max = Math.max(1, ...rows.map(([, v]) => Math.abs(v)));
  return (
    <div>
      {rows.map(([label, v]) => (
        <div key={label} style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
          <span style={{ width: 70, fontSize: 13, color: 'var(--muted)' }}>{label}</span>
          <span
            style={{
              height: 10,
              width: `${Math.max(2, (Math.abs(v) / max) * 120)}px`,
              borderRadius: 5,
              background: v >= 0 ? 'var(--accent)' : 'var(--danger)',
            }}
          />
          <span className={`num ${v >= 0 ? 'pos' : 'neg'}`} style={{ fontSize: 13 }}>
            {fmtSignedPct(v / 100)}
          </span>
        </div>
      ))}
    </div>
  );
}

export default function Planner({
  pool,
  onAddToCompare,
}: {
  pool: Pool;
  onAddToCompare: (pool: Pool) => void;
}) {
  const observedH24 = num(pool.attributes.price_change_percentage.h24);
  const [deposit, setDeposit] = useState(1000);
  const [days, setDays] = useState(30);
  const [feeRatePct, setFeeRatePct] = useState(defaultFeeRate(pool.dex?.id) * 100);
  const [priceMove, setPriceMove] = useState(() => clampMove(observedH24));
  const [moveCapped, setMoveCapped] = useState(() => clampMove(observedH24) !== observedH24);
  const [ohlcv, setOhlcv] = useState<OhlcvPoint[] | null>(null);
  const [ohlcvState, setOhlcvState] = useState<'idle' | 'loading' | 'needs-key' | 'error' | 'done'>('idle');

  // Reset the fee default and the scenario move when the pool changes.
  useEffect(() => {
    setFeeRatePct(defaultFeeRate(pool.dex?.id) * 100);
    setPriceMove(clampMove(observedH24));
    setMoveCapped(clampMove(observedH24) !== observedH24);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pool.address]);

  // Price history: only available with an API key.
  useEffect(() => {
    let cancelled = false;
    if (getApiMode() === 'keyless') {
      setOhlcvState('needs-key');
      setOhlcv(null);
      return;
    }
    setOhlcvState('loading');
    getPoolOhlcv(pool.address, 'day', 1, 30)
      .then((data) => {
        if (cancelled) return;
        setOhlcv(data);
        setOhlcvState('done');
        // Pre-fill the scenario with the realised move over the holding window.
        if (data.length >= 2) {
          const first = data[0].close;
          const last = data[data.length - 1].close;
          if (first > 0) {
            const realised = ((last - first) / first) * 100;
            setPriceMove(clampMove(realised));
            setMoveCapped(clampMove(realised) !== realised);
          }
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setOhlcvState(err instanceof NeedsApiKeyError ? 'needs-key' : 'error');
      });
    return () => {
      cancelled = true;
    };
  }, [pool.address]);

  const result = useMemo(
    () =>
      planPosition({
        depositUsd: deposit,
        holdingDays: days,
        feeRate: feeRatePct / 100,
        priceMovePct: priceMove / 100,
        volume24hUsd: num(pool.attributes.volume_usd.h24),
        tvlUsd: num(pool.attributes.reserve_in_usd),
      }),
    [deposit, days, feeRatePct, priceMove, pool],
  );

  const tvl = num(pool.attributes.reserve_in_usd);
  const vol24 = num(pool.attributes.volume_usd.h24);
  const chartData = (ohlcv ?? []).map((p) => ({
    date: new Date(p.timestamp * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
    price: p.close,
  }));

  return (
    <div className="grid-2">
      <div>
        <div className="card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
            <span className="token-icons">
              <TokenIcon imageUrl={pool.baseToken?.image_url} symbol={pool.baseToken?.symbol} />
              <TokenIcon imageUrl={pool.quoteToken?.image_url} symbol={pool.quoteToken?.symbol} />
            </span>
            <h2 style={{ fontSize: 20 }}>{pool.name}</h2>
            <span className="dex-chip">{pool.dex?.name ?? pool.dex?.id ?? '—'}</span>
          </div>
          <p style={{ color: 'var(--muted)', fontSize: 14, marginBottom: 14 }}>
            Price <span className="num">${num(pool.attributes.base_token_price_usd).toLocaleString('en-US', { maximumSignificantDigits: 6 })}</span>
            {' · '}24h volume <span className="num">{fmtUsd(vol24, 0)}</span>
            {' · '}TVL <span className="num">{fmtUsd(tvl, 0)}</span>
            {' · '}Pool created {new Date(pool.attributes.pool_created_at).toLocaleDateString('en-US')}
          </p>

          <h3 style={{ fontSize: 14, marginBottom: 10 }}>Base token price change</h3>
          <ChangeLadder pool={pool} />

          <h3 style={{ fontSize: 14, margin: '18px 0 10px' }}>Price history (30 days)</h3>
          {ohlcvState === 'needs-key' && (
            <div className="callout warn">
              Daily price history needs a CoinGecko API key. In keyless mode the planner uses the
              observed 24h move below as the scenario. Add your Analyst key to <code>.env</code> to
              unlock history, pool search and top pools.
            </div>
          )}
          {ohlcvState === 'loading' && <p className="loading">Loading price history…</p>}
          {ohlcvState === 'error' && (
            <p className="empty">Price history could not be loaded for this pool.</p>
          )}
          {ohlcvState === 'done' && chartData.length > 1 && (
            <div style={{ height: 220 }}>
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 5, right: 5, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e8e3d8" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis
                    domain={['auto', 'auto']}
                    tick={{ fontSize: 11 }}
                    tickFormatter={(v: number) => `$${v.toLocaleString('en-US', { maximumSignificantDigits: 4 })}`}
                    width={70}
                  />
                  <Tooltip
                    formatter={(v) => [`$${Number(v).toLocaleString('en-US', { maximumSignificantDigits: 6 })}`, 'Close']}
                  />
                  <Area type="monotone" dataKey="price" stroke="#0e7a5f" fill="#e2f2ec" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
          <p style={{ fontSize: 12, color: 'var(--faint)', marginTop: 8 }}>
            Price data by{' '}
            <a href="https://www.coingecko.com/" target="_blank" rel="noreferrer">
              CoinGecko
            </a>
            .
          </p>
        </div>

        <div className="card">
          <h3 style={{ fontSize: 16, marginBottom: 12 }}>Your position</h3>
          <div className="field">
            <label htmlFor="deposit">Deposit (USD)</label>
            <input
              id="deposit"
              type="number"
              min={0}
              step={100}
              value={deposit}
              onChange={(e) => setDeposit(Math.max(0, Number(e.target.value) || 0))}
            />
            <p className="hint">
              Your share of this pool: {fmtPct(result.poolSharePct / 100, 2)} of {fmtUsd(tvl, 0)} TVL.
            </p>
          </div>
          <div className="field">
            <label>Holding period</label>
            <div className="range-row">
              {DAY_OPTIONS.map((d) => (
                <button
                  key={d}
                  className={`btn secondary${days === d ? ' active' : ''}`}
                  onClick={() => setDays(d)}
                >
                  {d}d
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <label htmlFor="fee">LP fee rate (%)</label>
            <input
              id="fee"
              type="number"
              min={0}
              max={5}
              step={0.05}
              value={feeRatePct}
              onChange={(e) => setFeeRatePct(Math.max(0, Number(e.target.value) || 0))}
            />
            <p className="hint">
              Default {defaultFeeRate(pool.dex?.id) * 100}% for {pool.dex?.name ?? 'this DEX'}. Meteora
              fees are dynamic, so treat this as an assumption, not a quote.
            </p>
          </div>
          <div className="field">
            <label htmlFor="move">Expected price move of {pool.baseToken?.symbol ?? 'base token'} (%)</label>
            <input
              id="move"
              type="number"
              step={1}
              value={priceMove}
              onChange={(e) => setPriceMove(Number(e.target.value) || 0)}
            />
            <p className="hint">
              Pre-filled with the observed {ohlcvState === 'done' ? '30-day' : '24-hour'} move
              ({fmtSignedPct(observedH24 / 100)} in 24h)
              {moveCapped ? ', capped at +300% / −90% so the scenario stays readable' : ''}. This is a
              scenario, not a prediction.
            </p>
          </div>
          <div className="range-row" style={{ marginBottom: 12 }}>
            {[-50, -20, 0, 20, 50, 100].map((m) => (
              <button key={m} className="btn secondary" onClick={() => setPriceMove(m)}>
                {m > 0 ? `+${m}%` : `${m}%`}
              </button>
            ))}
          </div>
          <button className="btn secondary" onClick={() => onAddToCompare(pool)}>
            Add this pool to compare
          </button>
        </div>
      </div>

      <div>
        <div className="card">
          <h3 style={{ fontSize: 16, marginBottom: 4 }}>Outcome over {days} days</h3>
          <p style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 14 }}>
            For a {fmtUsd(deposit, 0)} deposit in {pool.name} on {pool.dex?.name ?? pool.dex?.id}.
          </p>
          <div className="result-grid">
            <div className="result-box">
              <div className="label">Fee income</div>
              <div className="value num" style={{ color: 'var(--accent-dark)' }}>
                {fmtUsd(result.feeIncomeUsd)}
              </div>
              <div className="note">Fee APR {fmtPct(result.feeAprPct, 1)} at current volume</div>
            </div>
            <div className="result-box">
              <div className="label">Impermanent loss</div>
              <div className="value num" style={{ color: 'var(--danger)' }}>
                −{fmtUsd(result.ilLossUsd)}
              </div>
              <div className="note">
                {fmtPct(result.ilFraction, 2)} of deposit at {fmtSignedPct(priceMove / 100)} move
              </div>
            </div>
            <div
              className={`result-box ${result.netUsd >= 0 ? 'net-positive' : 'net-negative'}`}
              style={{ gridColumn: '1 / -1' }}
            >
              <div className="label">Net outcome</div>
              <div className="value num">{fmtSignedUsd(result.netUsd)}</div>
              <div className="note">
                {fmtSignedPct(result.netPct)} of your deposit. Fees {result.netUsd >= 0 ? 'cover' : 'do not cover'} the
                impermanent loss at this price move.
              </div>
            </div>
            <div className="result-box">
              <div className="label">Break-even move up</div>
              <div className="value num">
                {breakEvenLabel(result.breakEvenUpPct, result.feeIncomeUsd, deposit, 'up')}
              </div>
              <div className="note">
                {result.feeIncomeUsd >= deposit && deposit > 0
                  ? 'Fees cover IL at any price move'
                  : 'Fees cover IL up to this rise'}
              </div>
            </div>
            <div className="result-box">
              <div className="label">Break-even move down</div>
              <div className="value num">
                {breakEvenLabel(result.breakEvenDownPct, result.feeIncomeUsd, deposit, 'down')}
              </div>
              <div className="note">
                {result.feeIncomeUsd >= deposit && deposit > 0
                  ? 'Fees cover IL at any price move'
                  : 'Fees cover IL down to this fall'}
              </div>
            </div>
          </div>

          <div className="assumptions">
            <strong>Assumptions behind these numbers</strong>
            <ul>
              <li>24h volume stays at {fmtUsd(vol24, 0)} for the whole {days}-day period.</li>
              <li>LP fee rate is {feeRatePct}% of volume; your share is {fmtPct(result.poolSharePct / 100, 2)} of the pool.</li>
              <li>Price moves {fmtSignedPct(priceMove / 100)} and then stays there; IL uses the standard constant-product formula.</li>
              <li>No extra rewards, airdrops or Meteora dynamic-fee spikes are counted.</li>
              <li>Slippage and gas on entering and exiting are not included.</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
