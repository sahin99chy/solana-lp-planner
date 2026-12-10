import react from '@vitejs/plugin-react';
import { HttpsProxyAgent } from 'https-proxy-agent';
import { defineConfig, loadEnv } from 'vite';

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  // In dev, CoinGecko calls go through a same-origin proxy so the browser
  // never has to reach api.coingecko.com directly (sandbox egress can be
  // flaky for browser traffic). The proxy target follows the key: with a
  // key it proxies to the Pro API, without one to the public API.
  // In production the app calls CoinGecko directly for prices and
  // GeckoTerminal for onchain pool data when keyless (both allow CORS);
  // with a key, everything goes to the Pro API.
  // Node's proxy must be told to use the VM egress proxy explicitly,
  // otherwise TLS to CoinGecko fails inside the sandbox.
  const proxyUrl =
    process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || process.env.http_proxy;
  const target =
    env.VITE_COINGECKO_API_BASE ??
    (env.VITE_COINGECKO_API_KEY
      ? 'https://pro-api.coingecko.com/api/v3'
      : 'https://api.coingecko.com/api/v3');
  return {
    // Project Pages URL: https://sahin99chy.github.io/solana-lp-planner/
    base: '/solana-lp-planner/',
    plugins: [react()],
    server: {
      proxy: {
        '/cg-api': {
          target,
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/cg-api/, ''),
          agent: proxyUrl ? new HttpsProxyAgent(proxyUrl) : undefined,
        },
      },
    },
  };
});
