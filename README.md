# Holobiont

Four worlds, one weather. A lighthouse keeper steers boats home through the fog. In a different game, a reef keeper needs
that same light to grow air. Neither is told the other exists.

A Noct-Tech game. Concept and final say: Joe Carter. All rights reserved.

## Play it

- **The Hack-mas entry:** https://holobiont-cauom.sprites.app. It runs the commit it was entered with, `cae3e52`, which has
  the lighthouse and the reef.
- **This version**, with everything below: needs Node 22.

  ```sh
  npm ci
  npm run build && npm start   # then open http://127.0.0.1:8787
  ```

To see the whole idea on your own, choose **Try every side on this device**. Hold the lighthouse's light on
the deep water, swap to the reef, and watch the kelp brighten two seconds later.

## The worlds

| World              | What you do                                                        | What it gives the others                               |
| ------------------ | ------------------------------------------------------------------ | ------------------------------------------------------ |
| **The lighthouse** | Hold a light on the water and lead boats round the rocks           | Light for the kelp, and silt if its river bank is bare |
| **The reef**       | Push bubbles of air down to the homes under the sea                | Warm water that comes back as rain                     |
| **The sky**        | Ride a balloon. You choose only the height, the wind does the rest | Rain for the lighthouse, moonlight for the reef        |
| **The leaf**       | Tilt one leaf of the lighthouse's willow to roll dew to its buds   | Water and a little lamp oil for the lighthouse         |

Each is a whole game alone and teaches itself one thing at a time. The lighthouse and the reef also have a town: people with
names who fish, garden, build, get hurt and trade. After six nights you can hand your world on and leave the next keeper
one thing.

**Together.** Only weather crosses between worlds. There are no names, messages or profiles, and nobody is told who is there.
When everyone agrees, the reveal shows all of it, and plays the same night again without one thing you did.

**The scientist.** Each keeper has a private notebook that watches only their own world. It writes a guess down before the
night, then marks itself right or wrong. It can suggest an experiment and can't touch anything.

**Machines.** You can play beside a world kept by fixed rules. It is always called a machine.

**Other games.** Another game can feel a keeper's weather, if that keeper allows it. [`docs/sdk.md`](docs/sdk.md) says how, and
[`examples/paper-boat`](examples/paper-boat) is a small game that does.

## How the entry meets the challenge

- **An agent on a Sprite.** In a shared world each scientist runs on the server, beside the world it studies.
- **A connector.** It reads its field guide from this repository through the Sprite's GitHub connector.
  https://holobiont-cauom.sprites.app/api/guide says where the guide in use came from and which revision it is.
- What has been proven there, and what hasn't: [step 11](docs/build-evidence/step-11.md).

## Check it

```sh
npm run check    # types, lint, tests, build, and a start of the built server
```

These use a real browser and need Chrome. The first group needs `npm run dev -- --port 5188 --host 127.0.0.1` running, and
the second needs `npm run build`.

| Script                                    | What it does                                                   |
| ----------------------------------------- | -------------------------------------------------------------- |
| `node tests/e2e/play.mjs <coast or reef>` | Learns a world as a new player would, then plays a full night  |
| `node tests/e2e/learn.mjs <sky or leaf>`  | The same for the other two                                     |
| `node tests/e2e/town.mjs coast`           | Runs a town for some nights                                    |
| `node tests/e2e/season.mjs`               | Keeps a world for a season and hands it on                     |
| `node tests/e2e/notebook.mjs`             | Uses every button in the notebook                              |
| `node tests/e2e/access.mjs`               | Small screens, names, focus, and a lesson with only a keyboard |
| `node tests/e2e/performance.mjs`          | What each world costs to draw                                  |
| `node tests/e2e/linked.mjs`               | Two browsers, one server: sharing, reveal and a second season  |
| `node tests/e2e/regions.mjs`              | Playing beside a machine                                       |
| `node tests/e2e/paper-boat.mjs`           | Another game feeling this one's weather                        |

What these can't show is how it feels to a person. Nobody has run a study, and no frame rate has been measured on a phone.
[`docs/launch.md`](docs/launch.md) lists everything still open.

## Run a server

Settings are in `.env.example`, and [`docs/operator-guide.md`](docs/operator-guide.md) covers backups, updates and costs.
`GET /health` gives the exact commit that was built. Shared worlds are kept in one SQLite file, which one server process may
use at a time. After any deliberate change to the rule file, run `npm run rules:pin`.

## Where things are

| Path                        | What it does                                                |
| --------------------------- | ----------------------------------------------------------- |
| `rules/tide-family-v1.json` | Every number in the game's physics, hashed and checked      |
| `packages/rules`            | Reads and validates that file                               |
| `packages/simulation`       | The worlds themselves: pure, repeatable, double-entry books |
| `packages/scientist`        | The notebook, and the field guide it reads                  |
| `packages/reveal`           | Works out what each keeper did to the other                 |
| `packages/keepers`          | The fixed rules that keep a machine's world                 |
| `packages/protocol`         | Every message a player may send, and what comes back        |
| `packages/sdk`              | What another game needs to feel the weather                 |
| `apps/client`               | What the player sees and touches, one folder per world      |
| `apps/server`               | Serves the client and keeps shared worlds                   |
| `examples/paper-boat`       | A separate little game that uses the SDK                    |
| `docs/laws.md`              | The physics in words                                        |
| `docs/safety.md`            | What people can and can't do to each other                  |
| `docs/build-evidence`       | What was tested at each build step, and what is not done    |

The design is pinned in [`docs/blueprint-links.md`](docs/blueprint-links.md).
