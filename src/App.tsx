import { useCallback, useEffect, useMemo, useState } from 'react';
import { ConnectionProvider, WalletProvider } from '@solana/wallet-adapter-react';
import { WalletModalProvider } from '@solana/wallet-adapter-react-ui';
import { PhantomWalletAdapter, SolflareWalletAdapter } from '@solana/wallet-adapter-wallets';
import { clusterApiUrl } from '@solana/web3.js';
import '@solana/wallet-adapter-react-ui/styles.css';
import {
  NeedsApiKeyError,
  RateLimitError,
  getApiMode,
  getTrendingPools,
  type Pool,
} from './lib/coingecko';
import { SOLANA_RPC_URL } from './lib/solana';
import PoolTable from './components/PoolTable';
import Planner from './components/Planner';
import Compare from './components/Compare';
import WalletPanel from './components/WalletPanel';

type Tab = 'explore' | 'planner' | 'compare' | 'wallet';

const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'explore', label: 'Explore pools' },
  { id: 'planner', label: 'Plan a position' },
  { id: 'compare', label: 'Compare pools' },
  { id: 'wallet', label: 'My wallet' },
];

function tabFromUrl(): Tab {
  const t = new URLSearchParams(window.location.search).get('tab');
  return TABS.some((x) => x.id === t) ? (t as Tab) : 'explore';
}

function poolFromUrl(): string | null {
  return new URLSearchParams(window.location.search).get('pool');
}

export default function App() {
  const wallets = useMemo(
    () => [new PhantomWalletAdapter(), new SolflareWalletAdapter()],
    [],
  );
  const endpoint = useMemo(() => SOLANA_RPC_URL || clusterApiUrl('mainnet-beta'), []);

  const [tab, setTab] = useState<Tab>(tabFromUrl);
  const [pools, setPools] = useState<Pool[]>([]);
  const [loadState, setLoadState] = useState<'loading' | 'done' | 'error'>('loading');
  const [loadError, setLoadError] = useState('');
  const [selectedPool, setSelectedPool] = useState<Pool | null>(null);
  const [comparePools, setComparePools] = useState<Pool[]>([]);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const apiMode = getApiMode();

  const loadPools = useCallback(async () => {
    setLoadState('loading');
    try {
      const data = await getTrendingPools();
      setPools(data);
      setLastUpdated(new Date());
      setLoadState('done');
      const wanted = poolFromUrl();
      if (wanted) {
        const found = data.find((p) => p.address === wanted);
        if (found) {
          setSelectedPool(found);
          setTab('planner');
        }
      }
    } catch (e) {
      setLoadError(
        e instanceof RateLimitError
          ? e.message
          : e instanceof NeedsApiKeyError
            ? e.message
            : e instanceof Error
              ? e.message
              : 'Could not load pools.',
      );
      setLoadState('error');
    }
  }, []);

  useEffect(() => {
    loadPools();
  }, [loadPools]);

  const goToTab = (t: Tab) => {
    setTab(t);
    const params = new URLSearchParams(window.location.search);
    params.set('tab', t);
    window.history.replaceState(null, '', `${window.location.pathname}?${params.toString()}`);
  };

  const selectPool = (pool: Pool) => {
    setSelectedPool(pool);
    const params = new URLSearchParams(window.location.search);
    params.set('tab', 'planner');
    params.set('pool', pool.address);
    window.history.replaceState(null, '', `${window.location.pathname}?${params.toString()}`);
    setTab('planner');
  };

  const toggleCompare = (pool: Pool) => {
    setComparePools((prev) => {
      if (prev.some((p) => p.address === pool.address)) {
        return prev.filter((p) => p.address !== pool.address);
      }
      if (prev.length >= 3) return prev;
      return [...prev, pool];
    });
  };

  const addToCompare = (pool: Pool) => {
    setComparePools((prev) => {
      if (prev.some((p) => p.address === pool.address)) return prev;
      if (prev.length >= 3) return prev;
      return [...prev, pool];
    });
    goToTab('compare');
  };

  return (
    <ConnectionProvider endpoint={endpoint}>
      <WalletProvider wallets={wallets} autoConnect>
        <WalletModalProvider>
          <header className="app-header">
            <div className="header-inner">
              <div>
                <div className="logo">
                  LP Planner <span>· Solana</span>
                </div>
                <div className="header-sub">Fee income vs impermanent loss, from real pool data</div>
              </div>
              <div className="header-spacer" />
              <span className={`badge${apiMode === 'key' ? ' key' : ''}`}>
                <span className="dot" />
                {apiMode === 'key' ? 'CoinGecko API key connected' : 'Keyless demo mode'}
              </span>
              <span className="badge">Solana mainnet</span>
            </div>
          </header>

          <nav className="tabs">
            {TABS.map((t) => (
              <button
                key={t.id}
                className={`tab${tab === t.id ? ' active' : ''}`}
                onClick={() => goToTab(t.id)}
              >
                {t.label}
                {t.id === 'compare' && comparePools.length > 0 ? ` (${comparePools.length})` : ''}
              </button>
            ))}
          </nav>

          <main className="main">
            {apiMode === 'keyless' && (
              <div className="callout warn">
                Running keyless: pool data comes from GeckoTerminal, CoinGecko&apos;s onchain data
                service, and prices from the public CoinGecko API. Add the Analyst key to{' '}
                <code>.env</code> as <code>VITE_COINGECKO_API_KEY</code> to route everything
                through the CoinGecko Pro API instead. Nothing here is mocked: every number comes
                from a live API.
              </div>
            )}

            {tab === 'explore' && (
              <>
                <h1 className="section-title">Trending Solana pools</h1>
                <p className="section-sub">
                  Live pools from CoinGecko, with 24h volume and TVL. Pick one to plan a liquidity
                  position: the planner estimates fee income against impermanent loss and shows the
                  break-even price move.
                </p>
                {loadState === 'loading' && <p className="loading">Loading live pools from CoinGecko…</p>}
                {loadState === 'error' && (
                  <div className="callout error">
                    {loadError}{' '}
                    <button className="btn secondary small" onClick={loadPools} style={{ marginLeft: 8 }}>
                      Retry
                    </button>
                  </div>
                )}
                {loadState === 'done' && (
                  <div className="card">
                    <PoolTable
                      pools={pools}
                      selectedAddress={selectedPool?.address ?? null}
                      onSelect={selectPool}
                    />
                    <p style={{ fontSize: 12, color: 'var(--faint)', marginTop: 10 }}>
                      {lastUpdated ? `Updated ${lastUpdated.toLocaleTimeString('en-US')}. ` : ''}
                      <button className="btn secondary small" onClick={loadPools}>
                        Refresh
                      </button>
                    </p>
                  </div>
                )}
              </>
            )}

            {tab === 'planner' && (
              <>
                <h1 className="section-title">Plan a position</h1>
                <p className="section-sub">
                  Estimate what a liquidity position earns in fees and loses to impermanent loss,
                  from real volume, TVL and price data. Change the price move to see the risk.
                </p>
                {selectedPool ? (
                  <Planner pool={selectedPool} onAddToCompare={addToCompare} />
                ) : (
                  <div className="card">
                    <p className="empty">
                      No pool selected yet. Pick one from the Explore tab first.
                    </p>
                    <div style={{ textAlign: 'center' }}>
                      <button className="btn" onClick={() => goToTab('explore')}>
                        Browse pools
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}

            {tab === 'compare' && (
              <>
                <h1 className="section-title">Compare pools</h1>
                <p className="section-sub">
                  Same deposit, same holding period, same price move, side by side. Fee income is
                  what differs: it follows each pool's volume and TVL.
                </p>
                <Compare
                  pools={pools}
                  selected={comparePools}
                  onToggle={toggleCompare}
                  onPlan={selectPool}
                />
              </>
            )}

            {tab === 'wallet' && (
              <>
                <h1 className="section-title">My wallet</h1>
                <p className="section-sub">
                  Connect a Solana wallet to see your balances, priced live from CoinGecko.
                </p>
                <WalletPanel />
              </>
            )}
          </main>

          <footer className="footer">
            <span>
              Pool and price data by{' '}
              <a href="https://www.coingecko.com/" target="_blank" rel="noreferrer">
                CoinGecko
              </a>
              . Built for the Long Tail track on Superteam Earn, Dec 2026.
            </span>
            <span>Not financial advice. Estimates assume current 24h volume holds.</span>
          </footer>
        </WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}
