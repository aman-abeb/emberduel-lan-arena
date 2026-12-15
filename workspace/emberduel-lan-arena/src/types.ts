/** A 2D vector or point in arena world units. */
export interface Vec2 {
  x: number;
  y: number;
}

/** Unique identifier of a player, assigned when the match is created. */
export type PlayerId = string;

/**
 * Per-tick input for one player. The inputs array passed to `step` is
 * parallel to `state.players`, so a player's input is addressed by index.
 * Analog fields keep inputs trivially serializable for network transport.
 */
export interface PlayerInput {
  /** Horizontal movement in [-1, 1]; positive moves right. */
  moveX: number;
  /** Vertical movement in [-1, 1]; positive moves down. */
  moveY: number;
  /** Aim direction in radians (0 = +x axis, PI/2 = +y axis). */
  aimAngle: number;
  /** Whether the player wants to fire this tick. */
  shoot: boolean;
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

/**
 * Complete deterministic match state at a given tick. Players are stored in
 * a fixed-order array of 2-4 entries; a player's index in this array is also
 * the index of its input in the `PlayerInput[]` passed to `step`.
 */
export interface MatchState {
  tick: number;
  seed: number;
  arena: ArenaSize;
  players: Player[];
  projectiles: Projectile[];
  nextProjectileId: number;
  /** Winning player id once the match is decided; null while running or on a draw. */
  winnerId: PlayerId | null;
}

/** Neutral input used when a player provides no input for a tick. */
export const IDLE_PLAYER_INPUT: PlayerInput = {
  moveX: 0,
  moveY: 0,
  aimAngle: 0,
  shoot: false,
};
