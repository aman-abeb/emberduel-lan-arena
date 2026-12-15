import type { MatchState } from './types.js';

/**
 * Serializes a value to JSON with object keys sorted recursively, so equal
 * states always produce equal strings regardless of key insertion order.
 *
 * @param value - Any JSON-compatible value.
 * @returns The stable serialization.
 */
export function stableStringify(value: unknown): string {
  if (value === undefined) return 'null';
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  const body = keys
    .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
    .join(',');
  return `{${body}}`;
}

/**
 * Computes the 32-bit FNV-1a hash of a string.
 *
 * @param text - The string to hash.
 * @returns The hash as 8 lowercase hex characters.
 */
export function fnv1aHex(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/**
 * Hashes a full match state into a short deterministic digest. Two runs that
 * stay in lockstep produce identical digests at every tick; any divergence
 * (desync) shows up as a different hash.
 *
 * @param state - The match state to hash.
 * @returns The 8-character hex digest of the state.
 */
export function hashState(state: MatchState): string {
  return fnv1aHex(stableStringify(state));
}
