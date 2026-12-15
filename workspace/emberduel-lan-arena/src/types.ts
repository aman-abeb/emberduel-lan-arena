/** A 2D vector or point in arena world units. */
export interface Vec2 {
  x: number;
  y: number;
}

/** Unique identifier of a player, assigned by the lobby. */
export type PlayerId = string;

/** Per-tick input for one player. Booleans keep inputs trivially serializable. */
export interface Input {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  fire: boolean;
}

/** A projectile in flight. */
export interface Projectile {
  id: number;
  ownerId: PlayerId;
  pos: Vec2;
  vel: Vec2;
  /** Remaining lifetime in ticks. */
  ttl: number;
}

/** A duelist in the arena. */
export interface Player {
  id: PlayerId;
  name: string;
  pos: Vec2;
  health: number;
  alive: boolean;
  /** Ticks until the player may fire again. */
  fireCooldown: number;
  /** Number of opponents eliminated. */
  score: number;
}

/** Arena dimensions in world units. */
export interface ArenaSize {
  width: number;
  height: number;
}

/** Complete deterministic game state at a given tick. */
export interface GameState {
  tick: number;
  seed: number;
  arena: ArenaSize;
  players: Record<PlayerId, Player>;
  projectiles: Projectile[];
  nextProjectileId: number;
  /** Winning player id once the match is decided; null while running or on a draw. */
  winnerId: PlayerId | null;
}

/** Snapshot of every player's input for one tick. */
export type InputMap = Readonly<Record<PlayerId, Input>>;

/** Neutral input used when a player provides no input for a tick. */
export const IDLE_INPUT: Input = {
  up: false,
  down: false,
  left: false,
  right: false,
  fire: false,
};
