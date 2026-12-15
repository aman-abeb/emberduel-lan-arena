import { describe, expect, it } from 'vitest';
import { runBotMatch } from '../src/index.js';
import { createRng } from '../src/rng.js';
import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  MAX_PLAYERS,
  MIN_PLAYERS,
  PLAYER_MAX_HEALTH,
  PLAYER_RADIUS,
  PLAYER_SPEED,
  PROJECTILE_DAMAGE,
  PROJECTILE_RADIUS,
  PROJECTILE_SPEED,
  clampPlayerCount,
  createMatch,
  isFinished,
  step,
} from '../src/sim.js';
import type { MatchState, PlayerInput } from '../src/types.js';

const IDLE: PlayerInput = { moveX: 0, moveY: 0, aimAngle: 0, shoot: false };

/** Builds an inputs array parallel to `state.players`, with per-player overrides. */
function inputsFor(
  state: MatchState,
  overrides: (Partial<PlayerInput> | undefined)[] = [],
): PlayerInput[] {
  return state.players.map((_, i) => ({ ...IDLE, ...(overrides[i] ?? {}) }));
}

/** A 2-player match with both players moved to known positions. */
function twoPlayerState(): MatchState {
  const state = createMatch({ seed: 1, playerCount: 2 });
  state.players[0].pos = { x: 100, y: 270 };
  state.players[1].pos = { x: 160, y: 270 };
  return state;
}

describe('input-driven movement', () => {
  it('moves a player along the input vector at PLAYER_SPEED', () => {
    const state = twoPlayerState();
    state.players[0].pos = { x: 480, y: 270 };
    const next = step(state, inputsFor(state, [{ moveX: 1, moveY: 0 }]), createRng(1));
    expect(next.players[0].pos.x).toBe(480 + PLAYER_SPEED);
    expect(next.players[0].pos.y).toBe(270);
  });

  it('normalizes diagonal input to PLAYER_SPEED magnitude', () => {
    const state = twoPlayerState();
    state.players[0].pos = { x: 480, y: 270 };
    const next = step(state, inputsFor(state, [{ moveX: 1, moveY: 1 }]), createRng(1));
    const dx = next.players[0].pos.x - 480;
    const dy = next.players[0].pos.y - 270;
    expect(Math.sqrt(dx * dx + dy * dy)).toBeCloseTo(PLAYER_SPEED, 10);
    expect(dx).toBeCloseTo(dy, 10);
  });

  it('clamps out-of-range move vectors to magnitude 1', () => {
    const state = twoPlayerState();
    state.players[0].pos = { x: 480, y: 270 };
    const next = step(state, inputsFor(state, [{ moveX: 5, moveY: 0 }]), createRng(1));
    expect(next.players[0].pos.x).toBe(480 + PLAYER_SPEED);
  });

  it('clamps players to the arena bounds', () => {
    const state = twoPlayerState();
    state.players[0].pos = { x: ARENA_WIDTH - PLAYER_RADIUS - 1, y: ARENA_HEIGHT / 2 };
    const next = step(state, inputsFor(state, [{ moveX: 1 }]), createRng(1));
    expect(next.players[0].pos.x).toBe(ARENA_WIDTH - PLAYER_RADIUS);
    expect(next.players[0].pos.y).toBe(ARENA_HEIGHT / 2);
  });

  it('treats missing inputs as idle', () => {
    const state = twoPlayerState();
    const before = state.players.map((p) => ({ ...p.pos }));
    const next = step(state, [], createRng(1));
    expect(next.tick).toBe(state.tick + 1);
    next.players.forEach((p, i) => {
      expect(p.pos).toEqual(before[i]);
    });
  });
});

describe('aiming and projectiles', () => {
  it('fires a projectile along the input aim angle', () => {
    const state = twoPlayerState();
    state.players[1].pos = { x: 800, y: 100 };
    // Fixed RNG draw of 0.5 => zero spread, so the angle is exactly aimAngle.
    const rng = (): number => 0.5;
    const next = step(state, inputsFor(state, [{ aimAngle: Math.PI / 2, shoot: true }]), rng);
    expect(next.projectiles).toHaveLength(1);
    const proj = next.projectiles[0];
    expect(proj.ownerId).toBe(state.players[0].id);
    expect(proj.vel.x).toBeCloseTo(0, 10);
    expect(proj.vel.y).toBeCloseTo(PROJECTILE_SPEED, 10);
    expect(proj.pos.x).toBeCloseTo(100, 10);
    expect(proj.pos.y).toBeCloseTo(270 + PLAYER_RADIUS + PROJECTILE_RADIUS, 10);
  });

  it('damages a player hit by a projectile', () => {
    const state = twoPlayerState();
    const rng = (): number => 0.5;
    let s = state;
    for (let t = 0; t < 10; t += 1) {
      s = step(s, inputsFor(s, [{ aimAngle: 0, shoot: true }]), rng);
    }
    expect(s.players[1].health).toBe(PLAYER_MAX_HEALTH - PROJECTILE_DAMAGE);
    expect(s.players[1].alive).toBe(true);
  });

  it('ends the match when only one player remains alive', () => {
    const state = twoPlayerState();
    state.players[1].health = PROJECTILE_DAMAGE;
    const rng = (): number => 0.5;
    let s = state;
    for (let t = 0; t < 20 && s.winnerId === null; t += 1) {
      s = step(s, inputsFor(s, [{ aimAngle: 0, shoot: true }]), rng);
    }
    expect(s.players[1].alive).toBe(false);
    expect(s.winnerId).toBe(state.players[0].id);
    expect(s.players[0].score).toBe(1);
    expect(isFinished(s)).toBe(true);
  });
});

describe('match creation', () => {
  it('clamps the player count into 2..4', () => {
    expect(clampPlayerCount(1)).toBe(MIN_PLAYERS);
    expect(clampPlayerCount(2)).toBe(2);
    expect(clampPlayerCount(3)).toBe(3);
    expect(clampPlayerCount(9)).toBe(MAX_PLAYERS);
    expect(createMatch({ seed: 7, playerCount: 1 }).players).toHaveLength(MIN_PLAYERS);
    expect(createMatch({ seed: 7, playerCount: 6 }).players).toHaveLength(MAX_PLAYERS);
  });

  it('spawns 2-4 players inside the arena with stable ids', () => {
    const state = createMatch({ seed: 42, playerCount: 4 });
    expect(state.players.map((p) => p.id)).toEqual(['p1', 'p2', 'p3', 'p4']);
    for (const p of state.players) {
      expect(p.pos.x).toBeGreaterThanOrEqual(PLAYER_RADIUS);
      expect(p.pos.x).toBeLessThanOrEqual(ARENA_WIDTH - PLAYER_RADIUS);
      expect(p.pos.y).toBeGreaterThanOrEqual(PLAYER_RADIUS);
      expect(p.pos.y).toBeLessThanOrEqual(ARENA_HEIGHT - PLAYER_RADIUS);
      expect(p.health).toBe(PLAYER_MAX_HEALTH);
      expect(p.alive).toBe(true);
    }
    expect(state.tick).toBe(0);
    expect(state.winnerId).toBeNull();
  });
});

describe('headless bot match', () => {
  it('completes a 4-player bot free-for-all deterministically', () => {
    const a = runBotMatch({ seed: 0xbeef, playerCount: 4, maxTicks: 10_000 });
    const b = runBotMatch({ seed: 0xbeef, playerCount: 4, maxTicks: 10_000 });
    expect(a.playerCount).toBe(4);
    expect(a.finished).toBe(true);
    expect(a.ticks).toBeLessThanOrEqual(10_000);
    expect(a.stateHash).toMatch(/^[0-9a-f]{8}$/);
    expect(a.stateHash).toBe(b.stateHash);
  });

  it('clamps the requested player count', () => {
    const result = runBotMatch({ seed: 5, playerCount: 99, maxTicks: 1_000 });
    expect(result.playerCount).toBe(MAX_PLAYERS);
  });
});
