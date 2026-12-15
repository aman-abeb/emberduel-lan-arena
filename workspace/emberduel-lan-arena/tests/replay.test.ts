import { describe, expect, it } from 'vitest';
import { botInputs } from '../src/bots.js';
import { hashState } from '../src/hash.js';
import { runMatch } from '../src/index.js';
import { createRng } from '../src/rng.js';
import { createMatch, step } from '../src/sim.js';
import type { PlayerInput } from '../src/types.js';

const SEED = 0xd00d;
const TICKS = 10_000;
const MID_TICK = 5_000;
const PLAYERS = 2;

/**
 * Serializes an input array exactly like a replay file on disk would, proving
 * that recorded inputs survive a JSON round-trip unchanged.
 */
function serializeInputs(inputs: readonly PlayerInput[]): PlayerInput[] {
  return JSON.parse(JSON.stringify(inputs)) as PlayerInput[];
}

describe('recorded-input replay', () => {
  it('replays a recorded 10,000-tick 2-player bot match to the identical state hash', () => {
    // Run 1: simulate 10,000 ticks, recording every per-tick input serialized.
    let state = createMatch({ seed: SEED, playerCount: PLAYERS });
    const rng = createRng(SEED);
    const recorded: PlayerInput[][] = [];
    let midHash = '';
    for (let t = 0; t < TICKS; t += 1) {
      const inputs = botInputs(state);
      recorded.push(serializeInputs(inputs));
      state = step(state, inputs, rng);
      if (state.tick === MID_TICK) midHash = hashState(state);
    }
    expect(recorded).toHaveLength(TICKS);
    expect(state.tick).toBe(TICKS);
    const finalHash = hashState(state);

    // Run 2: fresh match with the same seed, driven only by the recording.
    let replay = createMatch({ seed: SEED, playerCount: PLAYERS });
    const replayRng = createRng(SEED);
    let replayMidHash = '';
    for (const inputs of recorded) {
      replay = step(replay, inputs, replayRng);
      if (replay.tick === MID_TICK) replayMidHash = hashState(replay);
    }
    expect(replay.tick).toBe(TICKS);
    expect(replayMidHash).not.toBe('');
    expect(replayMidHash).toBe(midHash);
    expect(hashState(replay)).toBe(finalHash);
  });

  it('replays the inputs recorded by runMatch to the same final hash', () => {
    const run = runMatch({
      seed: SEED,
      playerCount: PLAYERS,
      maxTicks: TICKS,
      inputsFor: (state) => botInputs(state),
    });
    expect(run.recordedInputs).toHaveLength(run.ticks);
    let replay = createMatch({ seed: SEED, playerCount: PLAYERS });
    const rng = createRng(SEED);
    for (const inputs of run.recordedInputs) {
      replay = step(replay, inputs, rng);
    }
    expect(replay.tick).toBe(run.ticks);
    expect(hashState(replay)).toBe(run.stateHash);
  });

  it('diverges when a single recorded input is tampered with', () => {
    const run = runMatch({
      seed: SEED,
      playerCount: PLAYERS,
      maxTicks: 2_000,
      inputsFor: (state) => botInputs(state),
    });
    const tampered = run.recordedInputs.map((inputs) =>
      inputs.map((input) => ({ ...input })),
    );
    tampered[10][0].shoot = !tampered[10][0].shoot;
    let replay = createMatch({ seed: SEED, playerCount: PLAYERS });
    const rng = createRng(SEED);
    for (const inputs of tampered) {
      replay = step(replay, inputs, rng);
    }
    expect(hashState(replay)).not.toBe(run.stateHash);
  });
});
