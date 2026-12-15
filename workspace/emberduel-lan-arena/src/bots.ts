import { IDLE_PLAYER_INPUT } from './types.js';
import type { MatchState, Player, PlayerId, PlayerInput } from './types.js';

/**
 * Preferred engagement distance per bot slot, in world units. A bot closes to
 * this range on its nearest opponent and then holds position, which makes
 * its shots land deterministically on the (equally holding) target.
 */
const PREFERRED_RANGE: readonly number[] = [180, 140, 200, 110];

/** Fallback engagement range for player counts beyond the table above. */
const DEFAULT_RANGE = 160;

/**
 * Computes one input per player for the current tick. The AI is a pure
 * function of the state — no clocks, no RNG, no I/O — so replays that use it
 * stay byte-identical.
 *
 * @param state - The current match state.
 * @returns An inputs array parallel to `state.players`.
 */
export function botInputs(state: MatchState): PlayerInput[] {
  return state.players.map((p, i) => {
    if (!p.alive) return { ...IDLE_PLAYER_INPUT };
    const target = nearestOpponent(state, p.id);
    if (target === null) return { ...IDLE_PLAYER_INPUT };
    const dx = target.pos.x - p.pos.x;
    const dy = target.pos.y - p.pos.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const preferred = PREFERRED_RANGE[i % PREFERRED_RANGE.length] ?? DEFAULT_RANGE;
    let moveX = 0;
    let moveY = 0;
    if (dist > preferred && dist > 0) {
      moveX = dx / dist;
      moveY = dy / dist;
    }
    return {
      moveX,
      moveY,
      aimAngle: dist > 0 ? Math.atan2(dy, dx) : 0,
      shoot: true,
    };
  });
}

/** Finds the nearest living opponent of `id`, or null if there is none. */
function nearestOpponent(state: MatchState, id: PlayerId): Player | null {
  const self = state.players.find((p) => p.id === id);
  if (self === undefined) return null;
  let best: Player | null = null;
  let bestD2 = Infinity;
  for (const other of state.players) {
    if (other.id === id || !other.alive) continue;
    const d2 = distanceSq(self.pos, other.pos);
    if (d2 < bestD2) {
      bestD2 = d2;
      best = other;
    }
  }
  return best;
}

/** Squared distance between two points. */
function distanceSq(a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}
