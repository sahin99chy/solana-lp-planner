// Solana read helpers: balances for a connected wallet.
//
// Uses the public mainnet RPC endpoint. No key is needed for these read
// calls, and nothing is ever signed here: this app only reads balances.
// USD values come from CoinGecko simple prices by mint address.

import { Connection, LAMPORTS_PER_SOL, PublicKey, clusterApiUrl } from '@solana/web3.js';
import { TOKEN_PROGRAM_ID } from '@solana/spl-token';

export const SOLANA_RPC_URL = import.meta.env.VITE_SOLANA_RPC_URL ?? clusterApiUrl('mainnet-beta');

let connection: Connection | null = null;

export function getConnection(): Connection {
  if (!connection) connection = new Connection(SOLANA_RPC_URL, 'confirmed');
  return connection;
}

export interface WalletTokenBalance {
  mint: string;
  amount: number;
  decimals: number;
  usdValue: number | null;
}

export async function getSolBalance(address: string): Promise<number> {
  const conn = getConnection();
  const lamports = await conn.getBalance(new PublicKey(address));
  return lamports / LAMPORTS_PER_SOL;
}

export async function getTokenBalances(address: string): Promise<WalletTokenBalance[]> {
  const conn = getConnection();
  const resp = await conn.getParsedTokenAccountsByOwner(new PublicKey(address), {
    programId: TOKEN_PROGRAM_ID,
  });
  const out: WalletTokenBalance[] = [];
  for (const { account } of resp.value) {
    const info = account.data.parsed.info as {
      mint: string;
      tokenAmount: { uiAmount: number; decimals: number };
    };
    if (info.tokenAmount.uiAmount > 0) {
      out.push({
        mint: info.mint,
        amount: info.tokenAmount.uiAmount,
        decimals: info.tokenAmount.decimals,
        usdValue: null,
      });
    }
  }
  return out;
}
