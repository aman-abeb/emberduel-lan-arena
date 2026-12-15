# Emberduel (emberduel-lan-arena)

Zero-config LAN arena: an authoritative Node WebSocket server plus a canvas browser client for 2-4 player real-time duels with deterministic ticks and reconnect handling. This milestone ships the deterministic core: a seeded RNG, a pure fixed-timestep simulation driven by an explicit per-tick `PlayerInput[]` API for 2-4 players, bot AI in its own module, and state hashing — proven by 10,000-tick zero-desync replay tests.

## Features

- Pure TypeScript fixed-timestep simulation (20 Hz) for 2-4 players: no I/O, no clocks, no mutation of inputs, so replays are exact
- Explicit input API: `step(state, inputs: PlayerInput[], rng)` consumes one `{moveX, moveY, aimAngle, shoot}` per player, indexed by player array position
- Seeded mulberry32 RNG: any match can be replayed byte-identically from its seed
- `createMatch({seed, playerCount})` spawns 2-4 players at seeded positions (count clamped to 2-4)
- `bots.ts` — pure bot AI that maps a `MatchState` to a `PlayerInput[]`
- FNV-1a state hashing over a stable JSON serialization for desync detection
- Headless bot free-for-all CLI with `--players 2..4` (`npm start -- --players 4`), no network
- Vitest suite proving seeded 4-player 10,000-tick replays produce identical state hashes

## Quickstart

Requires Node.js 20 or newer.

```bash
npm install
npm run build
npm start                      # headless 2-player bot match
npm start -- --players 4       # 4-player bot free-for-all
npm test                       # vitest run: determinism replays + sim behavior tests
npm run lint                   # eslint 9 flat config
```

## Example

```text
$ npm test

 ✓ tests/sim.test.ts (12 tests) 8ms
 ✓ tests/determinism.test.ts (6 tests) 42ms

 Test Files  2 passed (2)
      Tests  18 passed (18)

$ npm run build && npm start -- --players 4
Emberduel headless bot free-for-all (no network)
players=4 seed=58955 ticks=437 winner=p2 finished=true stateHash=9c1e4b07
```

The determinism tests replay the same seeded 4-player match twice for 10,000 ticks — once with bot inputs and once with scripted movement inputs — and assert the final and mid-replay (tick 5,000) state hashes are identical: zero desync.

## How it works

- `src/rng.ts` — mulberry32 seeded PRNG. Same seed, same sequence, every run.
- `src/types.ts` — core types: `Vec2`, `PlayerInput` (`moveX`, `moveY`, `aimAngle`, `shoot`), `Player`, `Projectile`, and `MatchState`, whose `players` is a fixed-order array of 2-4 players (player index = input index).
- `src/sim.ts` — the pure simulation. `createMatch({seed, playerCount})` spawns players at seeded positions; `step(state, inputs, rng)` returns a fresh state for the next tick: analog movement with clamping and normalization, aimed projectiles with seeded spread, collision damage, and a last-player-standing win condition.
- `src/bots.ts` — `botInputs(state)` maps the state to one `PlayerInput` per player: close to a preferred range on the nearest opponent, then hold and fire. Pure function of state, so bot-driven replays are deterministic.
- `src/hash.ts` — `stableStringify` (recursively sorted keys) plus 32-bit FNV-1a; `hashState(state)` gives a short digest compared across replays to detect desync.
- `src/index.ts` — CLI entry: parses `--players` (default 2, clamped 2-4), `--seed`, `--ticks`, runs a network-free bot free-for-all and prints player count, seed, ticks, winner, finished flag and final state hash.
- `tests/determinism.test.ts` — two seeded 4-player 10,000-tick replays must hash identically (final and mid-replay), different seeds/player counts must diverge, and `step` must not mutate its input state.
- `tests/sim.test.ts` — input-driven movement and normalization, arena clamping, aim-angle projectiles, projectile damage, win condition/score, match creation clamping, and headless bot-match completion.

## Running tests

`npm test` runs `vitest run` exactly once (never watch mode) and exits. All tests run offline with no API keys and no network access.

## Project layout

```text
emberduel-lan-arena/
├── package.json          # scripts: dev, build, start, test, lint
├── tsconfig.json         # strict TypeScript, NodeNext modules, ES2022
├── vitest.config.ts      # node environment, tests/**/*.test.ts
├── eslint.config.js      # eslint 9 flat config (js + typescript-eslint)
├── src/
│   ├── rng.ts            # seeded mulberry32 RNG
│   ├── types.ts          # Vec2, PlayerInput, Player, Projectile, MatchState
│   ├── sim.ts            # pure fixed-timestep step() + createMatch()
│   ├── bots.ts           # pure bot AI: MatchState -> PlayerInput[]
│   ├── hash.ts           # stableStringify + FNV-1a hashState()
│   └── index.ts          # headless bot free-for-all CLI (--players 2..4)
└── tests/
    ├── determinism.test.ts
    └── sim.test.ts
```

## Design notes

- **Determinism first**: the simulation never reads the clock, the network, or any global mutable state. Given the same seed and the same per-tick `PlayerInput[]`, `step` produces byte-identical states on any machine, which is what makes the 10,000-tick replay hash check meaningful.
- **Purity**: `step(state, inputs, rng)` returns a fresh `MatchState` and never mutates its arguments; a dedicated test hashes the input state before and after a step to prove it.
- **Input-indexed players**: players live in a fixed-order array, so the server can address inputs by index and each client can map its own index — no id lookups in the hot loop.
- **Offline by default**: `npm start` and `npm test` require no network, no API keys, and no external services.
