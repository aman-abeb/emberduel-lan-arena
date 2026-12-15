import { pathToFileURL } from 'node:url';
import { createRng } from './rng.js';
import { createInitialState, isFinished, step } from './sim.js';
import { hashState } from './hash.js';
import type { InputMap } from './types.js';

/** Outcome of a headless bot-vs-bot match. */
export interface BotMatchResult {
  seed: number;
  ticks: number;
  winnerId: string | null;
  stateHash: string;
}

/**
 * Runs a headless, network-free bot-vs-bot match with scripted deterministic
 * inputs and returns the final tick, winner and state hash. Useful as a
 * local smoke test of the simulation core.
 *
 * @param seed - Match seed for the RNG and initial state.
 * @param maxTicks - Tick cap for the match.
 * @returns The match result including the final state hash.
 */
export function runBotMatch(seed: number, maxTicks: number): BotMatchResult {
  let state = createInitialState(seed, [
    { id: 'bot-a', name: 'Bot A' },
    { id: 'bot-b', name: 'Bot B' },
  ]);
  const rng = createRng(seed);
  while (state.tick < maxTicks && !isFinished(state)) {
    const t = state.tick;
    const inputs: InputMap = {
      'bot-a': {
        up: t % 90 < 30,
        down: t % 90 >= 60,
        left: t % 70 < 35,
        right: false,
        fire: t % 20 === 0,
      },
      'bot-b': {
        up: false,
        down: t % 50 < 25,
        left: false,
        right: t % 60 < 30,
        fire: t % 20 === 5,
      },
    };
    state = step(state, inputs, rng);
  }
  return {
    seed,
    ticks: state.tick,
    winnerId: state.winnerId,
    stateHash: hashState(state),
  };
}

function main(): void {
  const result = runBotMatch(0xe44b, 10_000);
  console.log('Emberduel headless bot match (no network)');
  console.log(
    `seed=${result.seed} ticks=${result.ticks} winner=${result.winnerId ?? 'draw'} stateHash=${result.stateHash}`,
  );
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
