import { pathToFileURL } from 'node:url';
import { botInputs } from './bots.js';
import { hashState } from './hash.js';
import { createRng } from './rng.js';
import {
  MAX_PLAYERS,
  MIN_PLAYERS,
  clampPlayerCount,
  createMatch,
  isFinished,
  step,
} from './sim.js';
import type { MatchState, PlayerInput } from './types.js';

/** Options for a headless bot free-for-all match. */
export interface BotMatchOptions {
  /** Match seed for spawn placement and in-match randomness. */
  seed: number;
  /** Requested player count; clamped into [MIN_PLAYERS, MAX_PLAYERS]. */
  playerCount: number;
  /** Tick cap for the match. */
  maxTicks: number;
}

/** Outcome of a headless bot match. */
export interface BotMatchResult {
  seed: number;
  playerCount: number;
  ticks: number;
  winnerId: string | null;
  finished: boolean;
  stateHash: string;
}

/**
 * Supplies the per-tick inputs for a driven match. Pure functions of the
 * current state (and tick) keep driven matches deterministic and replayable.
 */
export type InputProvider = (state: MatchState, tick: number) => PlayerInput[];

/** Options for a headless match driven by an arbitrary input provider. */
export interface MatchRunOptions extends BotMatchOptions {
  /** Produces the inputs for each tick, e.g. bot AI or a recorded replay. */
  inputsFor: InputProvider;
}

/** Outcome of a driven match, including every recorded per-tick input. */
export interface MatchRunResult extends BotMatchResult {
  /**
   * The inputs consumed at each tick, in tick order. Together with the seed,
   * this array is a complete, serializable replay of the match.
   */
  recordedInputs: PlayerInput[][];
}

/**
 * Runs a headless, network-free match driven by `inputsFor`, recording every
 * per-tick input array so the run can be replayed exactly from its seed and
 * `recordedInputs`.
 *
 * @param options - Match seed, player count, tick cap and input provider.
 * @returns The match result plus the recorded per-tick inputs.
 */
export function runMatch(options: MatchRunOptions): MatchRunResult {
  let state = createMatch({ seed: options.seed, playerCount: options.playerCount });
  const rng = createRng(options.seed);
  const recordedInputs: PlayerInput[][] = [];
  while (state.tick < options.maxTicks && !isFinished(state)) {
    const inputs = options.inputsFor(state, state.tick);
    recordedInputs.push(inputs.map((input) => ({ ...input })));
    state = step(state, inputs, rng);
  }
  return {
    seed: state.seed,
    playerCount: state.players.length,
    ticks: state.tick,
    winnerId: state.winnerId,
    finished: isFinished(state),
    stateHash: hashState(state),
    recordedInputs,
  };
}

/**
 * Runs a headless, network-free bot free-for-all with the given player count
 * and returns the final tick, winner and state hash. Useful as a local smoke
 * test of the simulation core.
 *
 * @param options - Match seed, player count and tick cap.
 * @returns The match result including the final state hash.
 */
export function runBotMatch(options: BotMatchOptions): BotMatchResult {
  return runMatch({ ...options, inputsFor: (state) => botInputs(state) });
}

/** Parsed command-line options. */
interface CliOptions {
  players: number;
  seed: number;
  ticks: number;
}

function printUsage(): void {
  console.log(
    `Usage: node dist/index.js [--players ${MIN_PLAYERS}..${MAX_PLAYERS}] [--seed N] [--ticks N]`,
  );
}

/**
 * Parses CLI arguments of the form `--flag value` or `--flag=value`.
 * `--players` defaults to 2 and is clamped into [MIN_PLAYERS, MAX_PLAYERS].
 */
function parseArgs(argv: readonly string[]): CliOptions {
  let players = 2;
  let seed = 0xe44b;
  let ticks = 10_000;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      printUsage();
      process.exit(0);
    }
    const eq = arg.indexOf('=');
    const name = eq === -1 ? arg : arg.slice(0, eq);
    const inline = eq === -1 ? undefined : arg.slice(eq + 1);
    const value = (): string | undefined => {
      if (inline !== undefined) return inline;
      const next = argv[i + 1];
      if (next !== undefined && Number.isFinite(Number(next))) {
        i += 1;
        return next;
      }
      return undefined;
    };
    if (name === '--players') {
      const v = Number(value());
      if (Number.isFinite(v)) players = Math.round(v);
    } else if (name === '--seed') {
      const v = Number(value());
      if (Number.isFinite(v)) seed = Math.trunc(v);
    } else if (name === '--ticks') {
      const v = Number(value());
      if (Number.isFinite(v) && v > 0) ticks = Math.trunc(v);
    }
  }
  return { players: clampPlayerCount(players), seed: seed >>> 0, ticks };
}

function main(): void {
  const args = parseArgs(process.argv.slice(2));
  const result = runBotMatch({
    seed: args.seed,
    playerCount: args.players,
    maxTicks: args.ticks,
  });
  console.log('Emberduel headless bot free-for-all (no network)');
  console.log(
    `players=${result.playerCount} seed=${result.seed} ticks=${result.ticks} ` +
      `winner=${result.winnerId ?? 'draw'} finished=${result.finished} stateHash=${result.stateHash}`,
  );
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
