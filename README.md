# STARFARER — 12 planets, 7 signals, 6 resources: find the lost expedition before SOL 20

[![make.fun](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/icapt/starfarer/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/icapt/starfarer/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200)

Entry for the [make.fun space exploration bounty](https://make.fun/bounty/best-space-exploration-game-20261204-1200) by iCapt.

## What it is

STARFARER is a 2D cinematic canvas survey game. You are the rescue surveyor sent to find a lost expedition: hunt **7 lost signals** across **12 named planets**, slingshot past worlds on real gravity-assist routes, scan, land and harvest — and complete the survey before **SOL 20**.

- **12 planets**, each with its own anomaly and landing sites (VANTA, the black hole, has 0 — it holds Signal 7, the final arc).
- **6 resources** (fuel, energy, hull, Biomass, Xenocrystal, Titanium) with real trade-offs: Biomass can be kept for score or burned for +15 fuel.
- **Real slingshot mechanic** — gravity assists are simulated, not drawn: on the canonical run, the assist leg used 10 fuel vs 11 direct, 199s vs 340s (2.32× faster).
- **24 landing sites, 12 discoveries, 12 feats, 12 ship upgrades** (4 systems × 3 tiers), 2 hazards.
- A per-SOL ledger, a route forecast before every commit, and a Run Report that teaches from failure ("WHAT WOULD HAVE SAVED YOU").

## Counts (verified)

12 planets / 6 resources / 12 discoveries / 24 landing sites / 12 upgrades / 12 feats / 2 hazards = **80 countable items** (68 content records + 12 upgrade entries).

## Canonical run (seed 1, deterministic)

**WON, SOL 13, score 1,240** — 12/12 charted, 7/7 signals, fuel 4/100, energy 82/100, hull 100/100, 10 feats, 9 landings, attempt 1.

## How to run

```sh
node serve.ts
# then open http://localhost:8080
```

The game is plain static files (`game/index.html` and its ES modules, no library, no network request). To build the judge dossier:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Requires Node 22. All designer numbers live in `game/src/config.js`.

## Files

- `main.ts` — dossier builder (Node 22, standard library only)
- `serve.ts` — local static server
- `game/index.html`, `game/src/*.js` — the game (config, world, render, main, input, shots, random)
- `vendor/makefun-game.ts` — vendored make.fun library (verbatim)
- `screenshots/` — 4 shots from the canonical run (cover, action, choice, end)

## License

MIT — see `LICENSE`.
