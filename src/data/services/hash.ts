import type { LedgerEntry } from '../models'

/** SHA-256 hex digest using the browser's Web Crypto API. */
export async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

/** The data that is hashed for one entry (everything except the hash itself). */
function entryData(e: LedgerEntry): string {
  const data: unknown[] = [e.no, e.karigarId, e.orderNo, e.kind, e.grams.toFixed(3), e.at.toISOString(), e.proof]
  if (e.note) data.push(e.note)
  return JSON.stringify(data)
}

/** hash(previous hash + entry data) — any edit to an earlier entry breaks every later hash. */
export function entryHash(previousHash: string, e: LedgerEntry): Promise<string> {
  return sha256Hex(previousHash + entryData(e))
}

export const GENESIS_HASH = '0'.repeat(64)

export type ChainCheck =
  | { status: 'ok'; count: number }
  /** Some entries are still being sealed (hash not stored yet). */
  | { status: 'pending'; count: number }
  | { status: 'broken'; count: number; brokenAt: number }

/** Recomputes every hash from the start and compares it with the stored one. */
export async function verifyChain(ledger: LedgerEntry[]): Promise<ChainCheck> {
  let prev = GENESIS_HASH
  for (const e of ledger) {
    if (!e.hash) return { status: 'pending', count: ledger.length }
    const h = await entryHash(prev, e)
    if (h !== e.hash) return { status: 'broken', count: ledger.length, brokenAt: e.no }
    prev = h
  }
  return { status: 'ok', count: ledger.length }
}
