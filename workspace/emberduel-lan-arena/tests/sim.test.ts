import { describe, expect, it } from 'vitest';
import { createRng } from '../src/rng.js';
import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  PLAYER_MAX_HEALTH,
  PLAYER_RADIUS,
  PROJECTILE_DAMAGE,
  createInitialState,
  step,
} from '../src/sim.js';
import type { GameState, Input } from '../src/types.js';

const IDLE: Input = { up: false, down: false, left: false, right: false, fire: false };

function twoPlayerState(): GameState {
  return createInitialState(1, [
    { id: 'a', name: 'A' },
    { id: 'b', name: 'B' },
  ]);
}

describe('simulation core', () => {
  it('clamps players to the arena bounds', () => {
    const state = twoPlayerState();
    state.players.a.pos = { x: ARENA_WIDTH - PLAYER_RADIUS - 1, y: ARENA_HEIGHT / 2 };
    const next = step(state, { a: { ...IDLE, right: true }, b: IDLE }, createRng(1));
    expect(next.players.a.pos.x).toBe(ARENA_WIDTH - PLAYER_RADIUS);
    expect(next.players.a.pos.y).toBe(ARENA_HEIGHT / 2);
  });

  it('damages a player hit by a projectile', () => {
    const state = twoPlayerState();
    state.players.a.pos = { x: 100, y: 270 };
    state.players.b.pos = { x: 160, y: 270 };
    let s = state;
    const rng = createRng(7);
    for (let t = 0; t < 20; t += 1) {
      s = step(s, { a: { ...IDLE, fire: true }, b: IDLE }, rng);
    }
    expect(s.players.b.health).toBeLessThan(PLAYER_MAX_HEALTH);
    expect(s.projectiles.length).toBeGreaterThan(0);
  });

  it('ends the match when only one player remains alive', () => {
    const state = twoPlayerState();
    state.players.a.pos = { x: 100, y: 270 };
    state.players.b.pos = { x: 160, y: 270 };
    state.players.b.health = PROJECTILE_DAMAGE;
    let s = state;
    const rng = createRng(7);
    for (let t = 0; t < 20 && s.winnerId === null; t += 1) {
      s = step(s, { a: { ...IDLE, fire: true }, b: IDLE }, rng);
    }
    expect(s.players.b.alive).toBe(false);
    expect(s.winnerId).toBe('a');
    expect(s.players.a.score).toBe(1);
  });

  it('produces identical RNG sequences for identical seeds', () => {
    const r1 = createRng(42);
    const r2 = createRng(42);
    const seq1 = Array.from({ length: 100 }, () => r1());
    const seq2 = Array.from({ length: 100 }, () => r2());
    expect(seq1).toEqual(seq2);
  });
});
