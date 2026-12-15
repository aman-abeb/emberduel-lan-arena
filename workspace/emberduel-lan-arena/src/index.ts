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
 * Runs a headless, network-free bot free-for-all with the given player count
 * and returns the final tick, winner and state hash. Useful as a local smoke
 * test of the simulation core.
 *
 * @param options - Match seed, player count and tick cap.
 * @returns The match result including the final state hash.
 */
export function runBotMatch(options: BotMatchOptions): BotMatchResult {
  let state = createMatch({ seed: options.seed, playerCount: options.playerCount });
  const rng = createRng(options.seed);
  while (state.tick < options.maxTicks && !isFinished(state)) {
    state = step(state, botInputs(state), rng);
  }
  return {
    seed: state.seed,
    playerCount: state.players.length,
    ticks: state.tick,
    winnerId: state.winnerId,
    finished: isFinished(state),
    stateHash: hashState(state),
  };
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
