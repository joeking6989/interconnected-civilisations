# Holobiont

Two worlds, one weather. A lighthouse keeper steers boats home through the fog. In a different game, a reef
keeper needs that same light to grow air. Neither is told the other exists.

A Noct-Tech game. Concept and final say: Joe Carter. Private repository, all rights reserved.

## Run it

Needs Node 22.

```sh
npm ci
npm run dev      # play while developing
npm run check    # types, lint, tests, build
npm start        # serve the finished build on http://127.0.0.1:8787
```

`GET /health` reports the version and the exact commit that was built.

To watch a scripted player learn the game in a real browser, lessons and one full night (needs Chrome):

```sh
npm run dev -- --port 5188 --host 127.0.0.1
node tests/e2e/play-coast.mjs evening 1
```

## How the coast plays

Six short lessons teach one thing at a time. Hold a finger on the water to shine the lamp. A helmsman who can see the light steers for it. Lead each boat
round the rocks before the tide turns. A narrow beam reaches far but heats the lens. A broad one stays cool but
falls short. Lamp oil has to cover the skiff, the late ferry and the scout, and it rarely covers all three.

## Where things are

| Path                        | What it does                                              |
| --------------------------- | --------------------------------------------------------- |
| `rules/tide-family-v1.json` | Every number in the game's physics, hashed and checked    |
| `packages/rules`            | Reads and validates that file                             |
| `packages/simulation`       | The world itself: pure, deterministic, double-entry books |
| `apps/client`               | What the player sees and touches                          |
| `apps/server`               | Serves the client and `/health`                           |
| `docs/laws.md`              | The physics in words                                      |
| `docs/build-evidence`       | What was tested at each build step, and what is not done  |

The design is pinned in [`docs/blueprint-links.md`](docs/blueprint-links.md).
