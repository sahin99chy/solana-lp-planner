import { useEffect, useState } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { WalletMultiButton } from '@solana/wallet-adapter-react-ui';
import { getSimplePrices, getToken } from '../lib/coingecko';
import { getSolBalance, getTokenBalances, type WalletTokenBalance } from '../lib/solana';
import { fmtUsd } from '../lib/math';

const SOL_MINT = 'So11111111111111111111111111111111111111112';

interface Row extends WalletTokenBalance {
  symbol: string;
  priceUsd: number | null;
}

export default function WalletPanel() {
  const { publicKey, connected } = useWallet();
  const [sol, setSol] = useState<number | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [state, setState] = useState<'idle' | 'loading' | 'error' | 'done'>('idle');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!connected || !publicKey) {
      setSol(null);
      setRows([]);
      setState('idle');
      return;
    }
    let cancelled = false;
    setState('loading');
    (async () => {
      try {
        const [solBal, tokens] = await Promise.all([
          getSolBalance(publicKey.toBase58()),
          getTokenBalances(publicKey.toBase58()),
        ]);
        const mints = [SOL_MINT, ...tokens.map((t) => t.mint)];
        const prices = await getSimplePrices(mints);
        const enriched: Row[] = await Promise.all(
          tokens.map(async (t) => {
            let symbol = `${t.mint.slice(0, 4)}…${t.mint.slice(-4)}`;
            try {
              const info = await getToken(t.mint);
              symbol = info.symbol;
            } catch {
              // Token metadata is a nice-to-have; the mint short form is fine.
            }
            return { ...t, symbol, priceUsd: prices[t.mint] ?? null, usdValue: prices[t.mint] ? t.amount * prices[t.mint] : null };
          }),
        );
        if (cancelled) return;
        setSol(solBal);
        setRows(enriched);
        setState('done');
      } catch (e) {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : 'Could not load balances.');
        setState('error');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [connected, publicKey]);

  const [solPrice, setSolPrice] = useState<number | null>(null);
  useEffect(() => {
    getSimplePrices([SOL_MINT])
      .then((p) => setSolPrice(p[SOL_MINT] ?? null))
      .catch(() => setSolPrice(null));
  }, []);

  const totalUsd =
    (sol != null && solPrice != null ? sol * solPrice : 0) +
    rows.reduce((sum, r) => sum + (r.usdValue ?? 0), 0);

  return (
    <div className="card">
      <h3 style={{ fontSize: 16, marginBottom: 6 }}>Your Solana wallet</h3>
      <p style={{ color: 'var(--muted)', fontSize: 14, marginBottom: 14 }}>
        Connect Phantom or Solflare to see your balances. This app only reads your wallet; it never
        asks you to sign anything. Token prices come from{' '}
        <a href="https://www.coingecko.com/" target="_blank" rel="noreferrer">
          CoinGecko
        </a>
        .
      </p>
      <WalletMultiButton />
      {connected && publicKey && (
        <div style={{ marginTop: 16 }}>
          <p style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 12 }} className="num">
            {publicKey.toBase58()}
          </p>
          {state === 'loading' && <p className="loading">Loading balances…</p>}
          {state === 'error' && <div className="callout error">{error}</div>}
          {state === 'done' && (
            <>
              <div className="result-grid" style={{ marginBottom: 14 }}>
                <div className="result-box">
                  <div className="label">SOL balance</div>
                  <div className="value num">{sol != null ? sol.toFixed(4) : '—'} SOL</div>
                  <div className="note">{solPrice != null && sol != null ? fmtUsd(sol * solPrice) : 'price unavailable'}</div>
                </div>
                <div className="result-box">
                  <div className="label">Total wallet value</div>
                  <div className="value num">{fmtUsd(totalUsd)}</div>
                  <div className="note">{rows.length} token {rows.length === 1 ? 'account' : 'accounts'} + SOL</div>
                </div>
              </div>
              {rows.length === 0 ? (
                <p className="empty">No SPL token balances in this wallet.</p>
              ) : (
                <div className="table-wrap">
                  <table className="pool-table">
                    <thead>
                      <tr>
                        <th>Token</th>
                        <th className="right">Amount</th>
                        <th className="right">Price</th>
                        <th className="right">Value</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r) => (
                        <tr key={r.mint} style={{ cursor: 'default' }}>
                          <td>
                            <span className="pair-name">{r.symbol}</span>
                            <br />
                            <span className="pair-sub num">
                              {r.mint.slice(0, 4)}…{r.mint.slice(-4)}
                            </span>
                          </td>
                          <td className="right num">{r.amount.toLocaleString('en-US', { maximumFractionDigits: 4 })}</td>
                          <td className="right num">{r.priceUsd != null ? `$${r.priceUsd.toLocaleString('en-US', { maximumSignificantDigits: 6 })}` : '—'}</td>
                          <td className="right num">{r.usdValue != null ? fmtUsd(r.usdValue) : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
