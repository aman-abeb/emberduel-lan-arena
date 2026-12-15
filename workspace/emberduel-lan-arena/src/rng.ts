/**
 * Deterministic seeded pseudo-random number generation (mulberry32).
 *
 * The same seed always produces the same sequence on every run and every
 * machine running the same JS engine, which is what makes match replays
 * byte-identical.
 */

/** A function returning the next pseudo-random float in the range [0, 1). */
export type Rng = () => number;

/**
 * Creates a mulberry32 RNG from a 32-bit unsigned seed.
 *
 * @param seed - Any number; it is coerced to a 32-bit unsigned integer.
 * @returns A function producing the next float in [0, 1) on each call.
 */
export function createRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Draws an integer in the inclusive range [min, max] using the given RNG.
 *
 * @param rng - The RNG to advance.
 * @param min - Inclusive lower bound.
 * @param max - Inclusive upper bound.
 * @returns The drawn integer.
 */
export function nextInt(rng: Rng, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1));
}
