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

A test copy runs at https://holobiont.onrender.com. It sleeps when nobody is there, so the first visit can take a
minute, and shared worlds are lost when it sleeps.

`GET /health` reports the version and the exact commit that was built. `GET /ready` says whether the server can keep
shared worlds. Settings are listed in `.env.example`. Shared worlds are kept in one SQLite file, which one server process
may use at a time.

To watch a scripted player learn either game in a real browser, lessons and one full night (needs Chrome):

```sh
npm run dev -- --port 5188 --host 127.0.0.1
node tests/e2e/play.mjs coast evening 1
node tests/e2e/play.mjs reef evening 1
```

To play a linked pair in two browsers against the built server:

```sh
npm run build && node tests/e2e/linked.mjs
```

After any deliberate change to the rule file, run `npm run rules:pin`.

## How it plays

**The lighthouse.** Hold a finger on the water to shine the lamp. A helmsman who can see the light steers for it. Lead
each boat round the rocks before the tide turns. The far beam reaches further but heats the lens. Lamp oil has to
cover the skiff, the late ferry and the scout, and it rarely covers all three.

**The reef.** Press behind a bubble of air and drag to push it home. Long drags are strong and cost more warmth. Keep
the kelp clear of silt, steer round the coral, and send the diver when there is air to spare.

Both teach themselves one thing at a time, in short lessons.

**Together.** Light sent into the deep water off the coast falls on the reef's kelp two seconds later. Warm water pushed up
a reef vent falls on the coast as rain three seconds later. Share a world from the menu with a one-use invite, or try
both sides on one screen.

## Where things are

| Path                        | What it does                                              |
| --------------------------- | --------------------------------------------------------- |
| `rules/tide-family-v1.json` | Every number in the game's physics, hashed and checked    |
| `packages/rules`            | Reads and validates that file                             |
| `packages/simulation`       | The world itself: pure, deterministic, double-entry books |
| `apps/client`               | What the player sees and touches, one folder per world    |
| `packages/protocol`         | Every message a player may send, and what comes back      |
| `apps/server`               | Serves the client and keeps shared worlds                 |
| `docs/laws.md`              | The physics in words                                      |
| `docs/build-evidence`       | What was tested at each build step, and what is not done  |

The design is pinned in [`docs/blueprint-links.md`](docs/blueprint-links.md).
