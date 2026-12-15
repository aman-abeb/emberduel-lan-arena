import type { GameState, InputMap, Player, PlayerId, Projectile } from './types.js';
import { IDLE_INPUT } from './types.js';
import type { Rng } from './rng.js';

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
/** Ticks a player must wait between shots. */
export const FIRE_COOLDOWN_TICKS = 12;
/** Maximum number of players in one arena. */
export const MAX_PLAYERS = 4;

/** Declarative description of a player joining a match. */
export interface PlayerSpec {
  id: PlayerId;
  name: string;
}

/**
 * Creates the initial state for a match. Players are placed deterministically
 * on a circle around the arena center, ordered by their spec index.
 *
 * @param seed - Match seed; drives all randomness via the RNG passed to step.
 * @param specs - The 2-4 players joining the arena.
 * @returns The tick-0 game state.
 */
export function createInitialState(seed: number, specs: PlayerSpec[]): GameState {
  if (specs.length < 2 || specs.length > MAX_PLAYERS) {
    throw new RangeError(`A match needs between 2 and ${MAX_PLAYERS} players, got ${specs.length}`);
  }
  const players: Record<PlayerId, Player> = {};
  const count = specs.length;
  const centerX = ARENA_WIDTH / 2;
  const centerY = ARENA_HEIGHT / 2;
  const radius = Math.min(ARENA_WIDTH, ARENA_HEIGHT) * 0.35;
  specs.forEach((spec, i) => {
    const angle = (2 * Math.PI * i) / count - Math.PI / 2;
    players[spec.id] = {
      id: spec.id,
      name: spec.name,
      pos: {
        x: centerX + radius * Math.cos(angle),
        y: centerY + radius * Math.sin(angle),
      },
      health: PLAYER_MAX_HEALTH,
      alive: true,
      fireCooldown: 0,
      score: 0,
    };
  });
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
 * it never mutates `state` and reads no clocks or I/O, so a replay of the
 * same seed, inputs and RNG sequence reproduces the state exactly.
 *
 * @param state - The current game state.
 * @param inputs - Per-player inputs for this tick; missing players idle.
 * @param rng - The match RNG, advanced only when a shot is fired.
 * @returns The next game state (a fresh object).
 */
export function step(state: GameState, inputs: InputMap, rng: Rng): GameState {
  const next: GameState = {
    tick: state.tick + 1,
    seed: state.seed,
    arena: { width: state.arena.width, height: state.arena.height },
    players: {},
    projectiles: [],
    nextProjectileId: state.nextProjectileId,
    winnerId: state.winnerId,
  };
  for (const id of Object.keys(state.players)) {
    const p = state.players[id];
    next.players[id] = { ...p, pos: { x: p.pos.x, y: p.pos.y } };
  }
  if (isFinished(state)) {
    return next;
  }

  // Movement and firing.
  for (const id of Object.keys(next.players)) {
    const p = next.players[id];
    if (!p.alive) continue;
    const input = inputs[id] ?? IDLE_INPUT;
    let dx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    let dy = (input.down ? 1 : 0) - (input.up ? 1 : 0);
    if (dx !== 0 && dy !== 0) {
      dx *= Math.SQRT1_2;
      dy *= Math.SQRT1_2;
    }
    p.pos.x = clamp(p.pos.x + dx * PLAYER_SPEED, PLAYER_RADIUS, state.arena.width - PLAYER_RADIUS);
    p.pos.y = clamp(p.pos.y + dy * PLAYER_SPEED, PLAYER_RADIUS, state.arena.height - PLAYER_RADIUS);
    if (p.fireCooldown > 0) p.fireCooldown -= 1;
    if (input.fire && p.fireCooldown === 0) {
      const target = nearestOpponent(state, id);
      const baseAngle =
        target === null ? 0 : Math.atan2(target.pos.y - p.pos.y, target.pos.x - p.pos.x);
      const angle = baseAngle + (rng() - 0.5) * 0.08;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      next.projectiles.push({
        id: next.nextProjectileId,
        ownerId: id,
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
  }

  // Projectile movement and collision.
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
    for (const id of Object.keys(next.players)) {
      const target = next.players[id];
      if (!target.alive || id === proj.ownerId) continue;
      const dx = target.pos.x - x;
      const dy = target.pos.y - y;
      const rr = PLAYER_RADIUS + PROJECTILE_RADIUS;
      if (dx * dx + dy * dy <= rr * rr) {
        target.health = Math.max(0, target.health - PROJECTILE_DAMAGE);
        if (target.health === 0) {
          target.alive = false;
          next.players[proj.ownerId].score += 1;
        }
        consumed = true;
        break;
      }
    }
    if (!consumed) survivors.push(moved);
  }
  next.projectiles = survivors;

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
 * @param state - The game state to inspect.
 */
export function isFinished(state: GameState): boolean {
  if (state.winnerId !== null) return true;
  return Object.values(state.players).every((p) => !p.alive);
}

/**
 * Lists the players still alive in the given state.
 *
 * @param state - The game state to inspect.
 */
export function alivePlayers(state: GameState): Player[] {
  return Object.values(state.players).filter((p) => p.alive);
}

/** Finds the nearest living opponent of `id`, breaking ties by sorted id. */
function nearestOpponent(state: GameState, id: PlayerId): Player | null {
  const self = state.players[id];
  let best: Player | null = null;
  let bestD2 = Infinity;
  for (const otherId of Object.keys(state.players).sort()) {
    const other = state.players[otherId];
    if (otherId === id || !other.alive) continue;
    const dx = other.pos.x - self.pos.x;
    const dy = other.pos.y - self.pos.y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) {
      bestD2 = d2;
      best = other;
    }
  }
  return best;
}

/** Clamps `value` into the inclusive range [min, max]. */
function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}
