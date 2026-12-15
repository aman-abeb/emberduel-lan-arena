import { describe, expect, it } from 'vitest';
import { botInputs } from '../src/bots.js';
import { runBotMatch, runMatch } from '../src/index.js';
import { MAX_PLAYERS, MIN_PLAYERS } from '../src/sim.js';
import type { MatchState, PlayerInput } from '../src/types.js';

const SEED = 0x5eed;
const MAX_TICKS = 10_000;

/** Distance at which the scripted hunter stops closing in on its target. */
const HUNT_RANGE = 60;

/**
 * Scripted inputs where player 1 hunts player 2 (who idles): player 1 closes
 * to HUNT_RANGE and fires, so player 2 is guaranteed to lose the duel.
 */
function hunterInputs(state: MatchState): PlayerInput[] {
  const idle: PlayerInput = { moveX: 0, moveY: 0, aimAngle: 0, shoot: false };
  return state.players.map((p, i) => {
    if (i !== 0 || !p.alive) return { ...idle };
    const target = state.players[1];
    if (target === undefined || !target.alive) return { ...idle };
    const dx = target.pos.x - p.pos.x;
    const dy = target.pos.y - p.pos.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const closing = dist > HUNT_RANGE && dist > 0;
    return {
      moveX: closing ? dx / dist : 0,
      moveY: closing ? dy / dist : 0,
      aimAngle: dist > 0 ? Math.atan2(dy, dx) : 0,
      shoot: true,
    };
  });
}

describe('headless CLI smoke test (src/index.ts)', () => {
  it('runs a short bot match to completion with a hex state hash', () => {
    const result = runBotMatch({ seed: SEED, playerCount: 2, maxTicks: MAX_TICKS });
    expect(result.seed).toBe(SEED);
    expect(result.playerCount).toBe(2);
    expect(result.finished).toBe(true);
    expect(result.ticks).toBeGreaterThan(0);
    expect(result.ticks).toBeLessThanOrEqual(MAX_TICKS);
    expect(result.stateHash).toMatch(/^[0-9a-f]{8}$/);
  });

  it('is deterministic: two runs with the same seed produce identical results', () => {
    const a = runBotMatch({ seed: SEED, playerCount: 2, maxTicks: MAX_TICKS });
    const b = runBotMatch({ seed: SEED, playerCount: 2, maxTicks: MAX_TICKS });
    expect(b.stateHash).toBe(a.stateHash);
    expect(b.winnerId).toBe(a.winnerId);
    expect(b.ticks).toBe(a.ticks);
  });

  it('clamps the requested player count into the supported range', () => {
    expect(runBotMatch({ seed: SEED, playerCount: 1, maxTicks: 1_000 }).playerCount).toBe(
      MIN_PLAYERS,
    );
    expect(runBotMatch({ seed: SEED, playerCount: 99, maxTicks: 1_000 }).playerCount).toBe(
      MAX_PLAYERS,
    );
  });

  it('runMatch drives a scripted duel to a guaranteed winner and records every input', () => {
    const run = runMatch({
      seed: SEED,
      playerCount: 2,
      maxTicks: MAX_TICKS,
      inputsFor: (state) => hunterInputs(state),
    });
    expect(run.finished).toBe(true);
    expect(run.winnerId).toBe('p1');
    expect(run.ticks).toBeGreaterThan(0);
    expect(run.ticks).toBeLessThanOrEqual(MAX_TICKS);
    expect(run.stateHash).toMatch(/^[0-9a-f]{8}$/);
    expect(run.recordedInputs).toHaveLength(run.ticks);
    expect(run.recordedInputs[0]).toHaveLength(2);
  });

  it('runMatch with bot inputs matches runBotMatch exactly', () => {
    const viaRunMatch = runMatch({
      seed: SEED,
      playerCount: 3,
      maxTicks: MAX_TICKS,
      inputsFor: (state) => botInputs(state),
    });
    const viaRunBotMatch = runBotMatch({ seed: SEED, playerCount: 3, maxTicks: MAX_TICKS });
    expect(viaRunMatch.stateHash).toBe(viaRunBotMatch.stateHash);
    expect(viaRunMatch.winnerId).toBe(viaRunBotMatch.winnerId);
    expect(viaRunMatch.ticks).toBe(viaRunBotMatch.ticks);
  });
});
