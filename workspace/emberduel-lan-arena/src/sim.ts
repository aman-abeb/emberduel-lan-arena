import { createRng, type Rng } from './rng.js';
import { IDLE_PLAYER_INPUT } from './types.js';
import type { MatchState, Player, PlayerInput, Projectile, Vec2 } from './types.js';

/** Simulation runs at a fixed 20 ticks per second. */
export const TICK_RATE_HZ = 20;
/** Duration of one simulation tick in milliseconds. */
export const TICK_MS = 1000 / TICK_RATE_HZ;
/** Arena width in world units. */
export const ARENA_WIDTH = 960;
/** Arena height in world units. */
export const ARENA_HEIGHT = 540;
/** Player collision radius in world units. */
export const PLAYER_RADIUS = 12;
/** Player movement speed in world units per tick. */
export const PLAYER_SPEED = 4;
/** Health each player starts with. */
export const PLAYER_MAX_HEALTH = 100;
/** Projectile speed in world units per tick. */
export const PROJECTILE_SPEED = 9;
/** Projectile collision radius in world units. */
export const PROJECTILE_RADIUS = 4;
/** Projectile lifetime in ticks. */
export const PROJECTILE_TTL = 90;
/** Damage dealt by one projectile hit. */
export const PROJECTILE_DAMAGE = 20;
/** Maximum aim deviation applied to each shot, in radians (± half of this). */
export const PROJECTILE_SPREAD_RAD = 0.08;
/** Ticks a player must wait between shots. */
export const FIRE_COOLDOWN_TICKS = 12;
/** Minimum number of players in one arena. */
export const MIN_PLAYERS = 2;
/** Maximum number of players in one arena. */
export const MAX_PLAYERS = 4;
/** Minimum separation between spawn points, in world units. */
export const SPAWN_MIN_SEPARATION = 140;
/** Margin kept between spawn points and arena walls, in world units. */
export const SPAWN_MARGIN = 60;

/** Options for creating a new match. */
export interface MatchOptions {
  /** Match seed; drives spawn placement and all in-match randomness. */
  seed: number;
  /** Desired player count; clamped into [MIN_PLAYERS, MAX_PLAYERS]. */
  playerCount: number;
}

/**
 * Clamps a requested player count into the supported 2-4 range.
 *
 * @param count - The requested player count.
 * @returns The clamped player count.
 */
export function clampPlayerCount(count: number): number {
  return clampInt(count, MIN_PLAYERS, MAX_PLAYERS);
}

/**
 * Creates the initial state for a match with `playerCount` players (clamped
 * to 2-4). Players are spawned at seeded random positions with a minimum
 * separation, using a dedicated RNG stream so spawn placement never disturbs
 * the in-match RNG sequence used by `step`.
 *
 * @param options - Match seed and requested player count.
 * @returns The tick-0 match state.
 */
export function createMatch(options: MatchOptions): MatchState {
  const count = clampPlayerCount(options.playerCount);
  const seed = options.seed >>> 0;
  const spawnRng = createRng((seed ^ 0x9e3779b9) >>> 0);
  const players: Player[] = [];
  for (let i = 0; i < count; i += 1) {
    players.push({
      id: `p${i + 1}`,
      name: `Player ${i + 1}`,
      pos: findSpawnPoint(spawnRng, players),
      health: PLAYER_MAX_HEALTH,
      alive: true,
      fireCooldown: 0,
      score: 0,
    });
  }
  return {
    tick: 0,
    seed,
    arena: { width: ARENA_WIDTH, height: ARENA_HEIGHT },
    players,
    projectiles: [],
    nextProjectileId: 1,
    winnerId: null,
  };
}

/**
 * Advances the simulation by exactly one fixed tick. The function is pure:
 * it never mutates `state` or `inputs` and reads no clocks or I/O, so a
 * replay of the same seed, inputs and RNG sequence reproduces the state
 * exactly.
 *
 * @param state - The current match state.
 * @param inputs - Per-player inputs for this tick, parallel to
 *   `state.players`; missing entries idle.
 * @param rng - The match RNG, advanced only when a shot is fired.
 * @returns The next match state (a fresh object).
 */
export function step(state: MatchState, inputs: readonly PlayerInput[], rng: Rng): MatchState {
  const next: MatchState = {
    tick: state.tick + 1,
    seed: state.seed,
    arena: { width: state.arena.width, height: state.arena.height },
    players: state.players.map((p) => ({ ...p, pos: { x: p.pos.x, y: p.pos.y } })),
    projectiles: [],
    nextProjectileId: state.nextProjectileId,
    winnerId: state.winnerId,
  };
  if (isFinished(state)) {
    return next;
  }

  // Movement and firing, one player at a time in stable array order.
  const fired: Projectile[] = [];
  next.players.forEach((p, i) => {
    if (!p.alive) return;
    const input = inputs[i] ?? IDLE_PLAYER_INPUT;
    let moveX = clamp(input.moveX, -1, 1);
    let moveY = clamp(input.moveY, -1, 1);
    const len = Math.sqrt(moveX * moveX + moveY * moveY);
    if (len > 1) {
      moveX /= len;
      moveY /= len;
    }
    p.pos.x = clamp(p.pos.x + moveX * PLAYER_SPEED, PLAYER_RADIUS, state.arena.width - PLAYER_RADIUS);
    p.pos.y = clamp(p.pos.y + moveY * PLAYER_SPEED, PLAYER_RADIUS, state.arena.height - PLAYER_RADIUS);
    if (p.fireCooldown > 0) p.fireCooldown -= 1;
    if (input.shoot && p.fireCooldown === 0) {
      const angle = input.aimAngle + (rng() - 0.5) * PROJECTILE_SPREAD_RAD;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      fired.push({
        id: next.nextProjectileId,
        ownerId: p.id,
        pos: {
          x: p.pos.x + cos * (PLAYER_RADIUS + PROJECTILE_RADIUS),
          y: p.pos.y + sin * (PLAYER_RADIUS + PROJECTILE_RADIUS),
        },
        vel: { x: cos * PROJECTILE_SPEED, y: sin * PROJECTILE_SPEED },
        ttl: PROJECTILE_TTL,
      });
      next.nextProjectileId += 1;
      p.fireCooldown = FIRE_COOLDOWN_TICKS;
    }
  });

  // Projectile movement and collision against players.
  const survivors: Projectile[] = [];
  for (const proj of state.projectiles) {
    const x = proj.pos.x + proj.vel.x;
    const y = proj.pos.y + proj.vel.y;
    const ttl = proj.ttl - 1;
    if (ttl <= 0 || x < 0 || x > state.arena.width || y < 0 || y > state.arena.height) {
      continue;
    }
    const moved: Projectile = { ...proj, pos: { x, y }, ttl };
    let consumed = false;
    for (const target of next.players) {
      if (!target.alive || target.id === proj.ownerId) continue;
      const dx = target.pos.x - x;
      const dy = target.pos.y - y;
      const rr = PLAYER_RADIUS + PROJECTILE_RADIUS;
      if (dx * dx + dy * dy <= rr * rr) {
        target.health = Math.max(0, target.health - PROJECTILE_DAMAGE);
        if (target.health === 0) {
          target.alive = false;
          const owner = next.players.find((candidate) => candidate.id === proj.ownerId);
          if (owner !== undefined) owner.score += 1;
        }
        consumed = true;
        break;
      }
    }
    if (!consumed) survivors.push(moved);
  }
  next.projectiles = survivors.concat(fired);

  // Win condition: exactly one player left standing.
  const alive = alivePlayers(next);
  if (alive.length === 1) {
    next.winnerId = alive[0].id;
  }
  return next;
}

/**
 * Returns true once the match is decided: a winner exists or nobody is alive.
 *
 * @param state - The match state to inspect.
 * @returns True when the match is over.
 */
export function isFinished(state: MatchState): boolean {
  if (state.winnerId !== null) return true;
  return state.players.every((p) => !p.alive);
}

/**
 * Lists the players still alive in the given state.
 *
 * @param state - The match state to inspect.
 * @returns The alive players, in array order.
 */
export function alivePlayers(state: MatchState): Player[] {
  return state.players.filter((p) => p.alive);
}

/**
 * Picks a seeded spawn point inside the arena, keeping at least
 * SPAWN_MIN_SEPARATION away from already placed players. Falls back to a
 * deterministic circle layout if rejection sampling fails.
 */
function findSpawnPoint(rng: Rng, placed: readonly Player[]): Vec2 {
  for (let attempt = 0; attempt < 64; attempt += 1) {
    const x = SPAWN_MARGIN + rng() * (ARENA_WIDTH - 2 * SPAWN_MARGIN);
    const y = SPAWN_MARGIN + rng() * (ARENA_HEIGHT - 2 * SPAWN_MARGIN);
    const point: Vec2 = { x, y };
    const minD2 = SPAWN_MIN_SEPARATION * SPAWN_MIN_SEPARATION;
    if (placed.every((p) => distanceSq(p.pos, point) >= minD2)) {
      return point;
    }
  }
  const angle = (2 * Math.PI * placed.length) / MAX_PLAYERS - Math.PI / 2;
  const radius = Math.min(ARENA_WIDTH, ARENA_HEIGHT) * 0.35;
  return {
    x: ARENA_WIDTH / 2 + radius * Math.cos(angle),
    y: ARENA_HEIGHT / 2 + radius * Math.sin(angle),
  };
}

/** Clamps `value` into the inclusive range [min, max]. */
function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

/** Clamps `value` into the inclusive integer range [min, max]. */
function clampInt(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(value)));
}

/** Squared distance between two points. */
function distanceSq(a: Vec2, b: Vec2): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}
