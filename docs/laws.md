# The laws of the water (tide-family v1)

The numbers live in [`rules/tide-family-v1.json`](../rules/tide-family-v1.json). The game reads that file and
nothing else. It is a **candidate**: the values come from the balance sweep in
`tests/integration/coast-balance.test.ts`, not from human playtests.

## One quantum joins the beat to the tide

The master blueprint counts light per beat in one place and per tide in another. Read literally, a single
four-beat hold would equal a kelp bed's whole tide of light, and the silt puzzle would solve itself.

So everything is counted in whole **grains**:

- One accepted beat of beam moves **1 grain** of light. One accepted beat of pump moves **1 grain** of water.
- **8 grains = 1 ledger unit**, the unit used in the bank, silt and oxygen example.
- A tide is **240 beats** (two minutes). A bed gets **4 units (32 grains)** of natural light per tide.

One extra unit of light for the reef therefore costs the coast 8 beam beats: two full holds, 8 grains of lamp
power and the heat that goes with them. Both worked examples in the blueprint stay exact.

## Routes

| Route           | Cause                          | Effect                       | Delay         |
| --------------- | ------------------------------ | ---------------------------- | ------------- |
| `surface-light` | Beam landing on a deep channel | Light on the paired kelp bed | 4 beats (2 s) |
| `reef-rain`     | Warm water pumped out          | Rain on the paired terrace   | 6 beats (3 s) |

A hold lasts at most 4 beats, then needs 2 beats to recover. Received energy is never passed on by itself.
Only a new action, paid for locally, sends anything.

An effect lands on the exact beat it is due or it is lost. If the receiver is away on that beat, nothing is saved up for
later, so a dropped connection can never look like a burst of signals. If either keeper stops sharing, whatever is on
its way is lost and the link never reopens.

## Where everything comes from and goes

| Unit   | Comes from                                 | Turns into or leaves as                     |
| ------ | ------------------------------------------ | ------------------------------------------- |
| Light  | Lamp power, topped up by the sun each tide | Reaches a deep channel, or scatters         |
| Heat   | Each lit beat                              | Cools into the air                          |
| Water  | Rain, hand pump                            | Terraces, lens washing, overflow to the sea |
| Oxygen | Kelp, 1 grain per usable grain of light    | Homes, dives                                |
| Soil   | Bare river bank in a storm                 | Settles on the reef, or caught in a trap    |
| Cargo  | Mainland                                   | Districts, or lost overboard                |
| Timber | Wreck, driftwood                           | Repairs                                     |

## The reef's own rules

A bed turns each usable grain of light into a grain of air, and lets go of it 4 grains to a bubble. Every grain of silt
on a bed soaks up a grain of light first. Each home needs 8 grains a tide, and a dive needs 16. A current costs 1 or 2
grains of warmth a beat, washes 2 grains of silt off a bed it crosses, and moves anything within 80 units of its line.
A clogged intake holds back 32 grains of warmth a tide for each of its three steps.

## Weather is independent

Natural rain, wind, daylight and swell are worked out from the session seed and the tide number alone. No player action is an
input, so nothing anyone does can change them.

## Lessons

A new keeper starts with six lessons on the coast or five on the reef, listed in the rule file. Each names the mechanics in play. The
rest are switched off in the simulation, not just hidden on screen: before oil is taught the lamp burns free, before
heat is taught the lens stays cold. A lesson ends as soon as its jobs are done. Full nights always run the whole tide.
