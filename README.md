# Emberduel (emberduel-lan-arena)

<!-- builder:badges:start -->
![TypeScript](https://img.shields.io/badge/typescript-strict-3178C6?logo=typescript&logoColor=white) ![Node.js](https://img.shields.io/badge/node.js-20%2B-5FA04E?logo=nodedotjs&logoColor=white) ![Vite](https://img.shields.io/badge/vite-646CFF?logo=vite&logoColor=white) ![License: MIT](https://img.shields.io/badge/license-MIT-green)
<!-- builder:badges:end -->


Zero-config LAN arena: an authoritative Node WebSocket server plus a canvas browser client for 2-4 player real-time duels with deterministic ticks and reconnect handling. This milestone ships the deterministic core: a seeded RNG, a pure fixed-timestep simulation, and state hashing, proven by a 10,000-tick zero-desync replay test.

## Features

- Pure TypeScript fixed-timestep simulation (20 Hz): no I/O, no clocks, no mutation of inputs, so replays are exact
- Seeded mulberry32 RNG: any match can be replayed byte-identically from its seed
- FNV-1a state hashing over a stable JSON serialization for desync detection
- Headless bot-vs-bot CLI match that runs locally with no network (`npm start`)
- Vitest suite proving two seeded 10,000-tick replays produce identical state hashes

## Quickstart

Requires Node.js 20 or newer.

```bash
npm install
npm run build
npm start     # headless bot match, prints the final state hash
npm test      # vitest run: determinism replay + sim behavior tests
npm run lint  # eslint 9 flat config
```

## Example

```text
$ npm test

 ✓ tests/sim.test.ts (4 tests) 6ms
 ✓ tests/determinism.test.ts (4 tests) 38ms

 Test Files  2 passed (2)
      Tests  8 passed (8)

$ npm run build && npm start
Emberduel headless bot match (no network)
seed=58955 ticks=10000 winner=bot-a stateHash=1b9f0c2e
```

The determinism test replays the same seeded match twice for 10,000 ticks with scripted inputs and asserts the final (and mid-replay, tick 5,000) state hashes are identical — zero desync.

## How it works

- `src/rng.ts` — mulberry32 seeded PRNG. Same seed, same sequence, every run.
- `src/types.ts` — core game types: `Vec2`, `Input`, `Player`, `Projectile`, `GameState`, `InputMap`.
- `src/sim.ts` — the pure simulation. `step(state, inputs, rng)` returns a fresh state for the next tick: movement with arena clamping, aimed projectiles with seeded spread, collision damage, and a last-player-standing win condition. `createInitialState(seed, specs)` places 2-4 players deterministically.
- `src/hash.ts` — `stableStringify` (recursively sorted keys) plus 32-bit FNV-1a; `hashState(state)` gives a short digest compared across replays to detect desync.
- `src/index.ts` — CLI entry: runs a network-free bot-vs-bot match and prints seed, ticks, winner and final state hash.
- `tests/determinism.test.ts` — two seeded 10,000-tick replays must hash identically (final and mid-replay), a different seed must diverge, and `step` must not mutate its input state.
- `tests/sim.test.ts` — bounds clamping, projectile damage, win condition/score, and RNG sequence equality.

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
│   ├── types.ts          # Vec2, Input, Player, Projectile, GameState, InputMap
│   ├── sim.ts            # pure fixed-timestep step() + createInitialState()
│   ├── hash.ts           # stableStringify + FNV-1a hashState()
│   └── index.ts          # headless bot-vs-bot CLI entry point
└── tests/
    ├── determinism.test.ts
    └── sim.test.ts
```

## Design notes

- **Determinism first**: the simulation never reads the clock, the network, or any global mutable state. Given the same seed and the same per-tick inputs, `step` produces byte-identical states on any machine, which is what makes the 10,000-tick replay hash check meaningful.
- **Purity**: `step(state, inputs, rng)` returns a fresh `GameState` and never mutates its argument; a dedicated test hashes the input state before and after a step to prove it.
- **Offline by default**: `npm start` and `npm test` require no network, no API keys, and no external services.
