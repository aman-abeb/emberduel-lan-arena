import { describe, expect, it } from 'vitest';
import { botInputs } from '../src/bots.js';
import { hashState } from '../src/hash.js';
import { createRng } from '../src/rng.js';
import { createMatch, step } from '../src/sim.js';
import type { PlayerInput } from '../src/types.js';

const SEED = 0xc0ffee;
const TICKS = 10_000;
const MID_TICK = 5_000;
const PLAYERS = 4;

interface ReplayResult {
  finalHash: string;
  midHash: string;
  tick: number;
}

/** Replays a seeded 4-player bot match, recording hashes along the way. */
function runBotReplay(seed: number, ticks: number): ReplayResult {
  let state = createMatch({ seed, playerCount: PLAYERS });
  const rng = createRng(seed);
  let midHash = '';
  for (let t = 0; t < ticks; t += 1) {
    state = step(state, botInputs(state), rng);
    if (state.tick === MID_TICK) midHash = hashState(state);
  }
  return { finalHash: hashState(state), midHash, tick: state.tick };
}

/** Scripted movement-only inputs: a pure function of tick and player index. */
function scriptedInputs(tick: number, playerCount: number): PlayerInput[] {
  return Array.from({ length: playerCount }, (_, i) => {
    const phase = tick / 50 + i * (Math.PI / 2);
    return {
      moveX: Math.cos(phase),
      moveY: Math.sin(phase),
      aimAngle: phase,
      shoot: false,
    };
  });
}

/** Replays a seeded match with scripted inputs for the full tick count. */
function runScriptedReplay(seed: number, playerCount: number, ticks: number): ReplayResult {
  let state = createMatch({ seed, playerCount });
  const rng = createRng(seed);
  let midHash = '';
  for (let t = 0; t < ticks; t += 1) {
    state = step(state, scriptedInputs(t, playerCount), rng);
    if (state.tick === MID_TICK) midHash = hashState(state);
  }
  return { finalHash: hashState(state), midHash, tick: state.tick };
}

describe('deterministic replay', () => {
  it('produces identical state hashes for two seeded 4-player 10,000-tick bot replays', () => {
    const a = runBotReplay(SEED, TICKS);
    const b = runBotReplay(SEED, TICKS);
    expect(a.tick).toBe(TICKS);
    expect(b.tick).toBe(TICKS);
    expect(a.finalHash).toBe(b.finalHash);
  });

  it('matches the hash mid-replay at tick 5,000 across bot replay runs', () => {
    const a = runBotReplay(SEED, TICKS);
    const b = runBotReplay(SEED, TICKS);
    expect(a.midHash).toBe(b.midHash);
    expect(a.midHash).not.toBe('');
  });

  it('produces identical hashes for two seeded 10,000-tick scripted replays', () => {
    const a = runScriptedReplay(SEED, PLAYERS, TICKS);
    const b = runScriptedReplay(SEED, PLAYERS, TICKS);
    expect(a.tick).toBe(TICKS);
    expect(a.finalHash).toBe(b.finalHash);
    expect(a.midHash).toBe(b.midHash);
    expect(a.midHash).not.toBe('');
  });

  it('diverges when the seed differs', () => {
    const a = runBotReplay(SEED, TICKS);
    const b = runBotReplay(SEED + 1, TICKS);
    expect(a.finalHash).not.toBe(b.finalHash);
  });

  it('diverges when the player count differs', () => {
    const a = runScriptedReplay(SEED, 4, TICKS);
    const b = runScriptedReplay(SEED, 2, TICKS);
    expect(a.finalHash).not.toBe(b.finalHash);
  });

  it('step is pure: it does not mutate the previous state', () => {
    const state = createMatch({ seed: SEED, playerCount: PLAYERS });
    const before = hashState(state);
    const inputs: PlayerInput[] = state.players.map(() => ({
      moveX: 1,
      moveY: 0.5,
      aimAngle: 1,
      shoot: true,
    }));
    step(state, inputs, createRng(SEED));
    expect(hashState(state)).toBe(before);
  });
});
