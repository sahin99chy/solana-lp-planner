// Browser polyfills for Node-only globals used by @solana/web3.js and the
// wallet adapters. This module MUST be imported before any other app code
// (it is the first import in main.tsx) because ES imports evaluate before
// the importing module's body runs.
import { Buffer } from 'buffer';

if (typeof window !== 'undefined') {
  const w = window as unknown as Record<string, unknown>;
  if (!w.Buffer) w.Buffer = Buffer;
  if (!w.global) w.global = window;
}
