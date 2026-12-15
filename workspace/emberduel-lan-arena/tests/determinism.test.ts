import { describe, expect, it } from 'vitest';
import { createRng } from '../src/rng.js';
import { createInitialState, step } from '../src/sim.js';
import { hashState } from '../src/hash.js';
import type { Input, InputMap } from '../src/types.js';

const SEED = 0xc0ffee;
const TICKS = 10_000;
const MID_TICK = 5_000;

/** Deterministic scripted input for one bot, purely a function of tick. */
function scriptedInput(playerId: 'p1' | 'p2', tick: number): Input {
  const phase = tick % 120;
  if (playerId === 'p1') {
    return {
      up: phase < 30,
      down: phase >= 60 && phase < 90,
      left: tick % 80 < 40,
      right: tick % 80 >= 40,
      fire: tick % 25 === 0,
    };
  }
  return {
    up: tick % 70 < 35,
    down: false,
    left: false,
    right: tick % 60 < 30,
    fire: tick % 25 === 12,
  };
}

interface ReplayResult {
  finalHash: string;
  midHash: string;
  tick: number;
}

/** Replays a seeded match with scripted inputs and records hashes along the way. */
function runReplay(seed: number, ticks: number): ReplayResult {
  let state = createInitialState(seed, [
    { id: 'p1', name: 'Ada' },
    { id: 'p2', name: 'Babbage' },
  ]);
  const rng = createRng(seed);
  let midHash = '';
  for (let t = 0; t < ticks; t += 1) {
    const inputs: InputMap = {
      p1: scriptedInput('p1', t),
      p2: scriptedInput('p2', t),
    };
    state = step(state, inputs, rng);
    if (t === MID_TICK - 1) midHash = hashState(state);
  }
  return { finalHash: hashState(state), midHash, tick: state.tick };
}

describe('deterministic replay', () => {
  it('produces identical state hashes for two seeded 10,000-tick runs', () => {
    const a = runReplay(SEED, TICKS);
    const b = runReplay(SEED, TICKS);
    expect(a.tick).toBe(TICKS);
    expect(b.tick).toBe(TICKS);
    expect(a.finalHash).toBe(b.finalHash);
  });

  it('matches the hash mid-replay at tick 5,000 across runs', () => {
    const a = runReplay(SEED, TICKS);
    const b = runReplay(SEED, TICKS);
    expect(a.midHash).toBe(b.midHash);
    expect(a.midHash).not.toBe('');
  });

  it('diverges when the seed differs', () => {
    const a = runReplay(SEED, TICKS);
    const b = runReplay(SEED + 1, TICKS);
    expect(a.finalHash).not.toBe(b.finalHash);
  });

  it('step is pure: it does not mutate the previous state', () => {
    const state = createInitialState(SEED, [
      { id: 'p1', name: 'Ada' },
      { id: 'p2', name: 'Babbage' },
    ]);
    const before = hashState(state);
    const inputs: InputMap = {
      p1: { up: true, down: false, left: false, right: true, fire: true },
      p2: { up: false, down: true, left: true, right: false, fire: true },
    };
    step(state, inputs, createRng(SEED));
    expect(hashState(state)).toBe(before);
  });
});
