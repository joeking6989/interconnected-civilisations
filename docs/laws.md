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
| `river-silt`    | Bare river bank in a storm     | Silt on the west kelp bed    | 8 beats (4 s) |

A hold lasts at most 4 beats, then needs 2 beats to recover. Received energy is never passed on by itself.
Only a new action, paid for locally, sends anything.

An effect lands on the exact beat it is due or it is lost. If the receiver is away on that beat, nothing is saved up for
later, so a dropped connection can never look like a burst of signals. If either keeper stops sharing, whatever is on
its way is lost and the link never reopens.

## Where everything comes from and goes

| Unit   | Comes from                                 | Turns into or leaves as                                  |
| ------ | ------------------------------------------ | -------------------------------------------------------- |
| Light  | Lamp power, topped up by the sun each tide | Reaches a deep channel, or scatters                      |
| Heat   | Each lit beat                              | Cools into the air                                       |
| Water  | Rain, hand pump                            | Terraces, lens washing, overflow to the sea              |
| Oxygen | Kelp, 1 grain per usable grain of light    | Homes, dives                                             |
| Soil   | Bare river bank in a storm                 | Settles on the reef, or caught in a trap for the gardens |
| Cargo  | Mainland                                   | Districts, or lost overboard                             |
| Timber | Wreck, willows, the old pier               | Repairs                                                  |
| Food   | Fish, gardens, the boat                    | Eaten, traded, or spoiled when the larder is full        |
| Fish   | Fish, and a few strays                     | Eaten, wasted by nets, or frightened off                 |
| Herbs  | The ledge, the boat                        | Used on the hurt                                         |

## The reef's own rules

A bed turns each usable grain of light into a grain of air, and lets go of it 4 grains to a bubble. Every grain of silt
on a bed soaks up a grain of light first. Each home needs 8 grains a tide, and a dive needs 16. A current costs 1 or 2
grains of warmth a beat, washes 2 grains of silt off a bed it crosses, and moves anything within 80 units of its line.
A clogged intake holds back 32 grains of warmth a tide for each of its three steps.

## The river bank

The bank has four plots. Each rooted plot holds one unit of soil. Once a tide a storm drops 8 units of rain on it over 16
beats: 4 soak in, 2 go back to the air and 2 run off as one grain a beat. Runoff carries at most one grain of soil a
beat, and only from plots with no roots, so two bare plots already fill the river and a third changes nothing.

The soil lands on the west kelp bed, where each grain soaks up a grain of light. The bed has 4 units of light a tide. The
town breathes 2 and a dive takes 2.

| What the coast did            | What the reef did | Usable light | Left for a dive |
| ----------------------------- | ----------------- | ------------ | --------------- |
| Left the willows standing     | Nothing           | 4            | 2, enough       |
| Felled two                    | Nothing           | 2            | 0               |
| Felled two                    | Hung the trap     | 3            | 1, one short    |
| Felled two, sent 1 unit extra | Hung the trap     | 4            | 2, enough       |

The ferry springs a leak after the first full night, and again after any night she strikes a rock. She takes 2 timber:
two willows, or the old pier, which gives it once and is then gone as a berth. Nobody has to mend her. The skiff alone can
feed the town.

A bare plot grows back for 8 grains of water, by hand or by itself once enough rain from the reef has soaked in. It holds
from the next tide. A fully choked intake gives the vents nothing, so the way back starts with a dive: light, air, dive,
warm water, rain, roots.

## The sky

The raft sinks by itself and climbs while its keeper burns, 1 grain of warmth a beat. Its speed up or down changes by 3 while
burning and by 1 the other way always. Four layers of air blow sideways at 7 to 11 units a beat, and neighbouring layers always
blow opposite ways. The winds and the thunderhead hold all night and change with the tide.

The tank holds 16 grains, fills 2 a beat in the low cloud, and empties 2 a beat into a garden. A garden needs 8 a night.
Gardens that get it send down wood for the stove: 12 grains each, and 24 from the high one. Thunder spills 2 grains a beat.

| Passes between         | Because                             | Takes   | Does                                                     |
| ---------------------- | ----------------------------------- | ------- | -------------------------------------------------------- |
| Coast to sky, warmth   | A hot lens cools                    | 5 beats | Lifts a raft over that side, and 1 grain joins its stove |
| Reef to sky, warmth    | Water pushed up a vent under a raft | 7 beats | The same. That grain never falls as rain                 |
| Sky to coast, rain     | The raft drops 4 grains of water    | 5 beats | Rain on that side                                        |
| Sky to reef, moonlight | The clouds are parted for 24 beats  | 3 beats | 8 grains of light on that bed                            |

A raft can catch at most every second grain over a vent, and none at all while it rests in the low cloud.

## The leaf

A leaf grows on the coast's first willow, which is the last one its keeper will ever fell. A lean of up to 2 steps each way adds 3
units a beat to every drop for each step, and each beat a drop keeps 8 tenths of its speed. Dew settles every 10 beats, 2
grains to a drop, while fewer than 4 drops lie there. A bud needs 4 grains a night, and a night is 120 beats. Curling the edges costs 6
grains of light and lasts 20 beats. A drop that reaches the stem is drunk, and each grain of it gives 2 grains of light.

The leaf and the coast only meet as averages over 16 beats. In each look, at most one grain of each of these passes:

| From the coast to the leaf       | If, of 16 beats                          |
| -------------------------------- | ---------------------------------------- |
| A grain of rain, as a small drop | It rained on the west, or stormed, for 2 |
| A grain of light, into its store | The lamp was lit and facing west for 4   |

| From the leaf to the coast        | If, of 16 beats               |
| --------------------------------- | ----------------------------- |
| A grain of rain on the west       | 2 grains ran down the stem    |
| A grain of oil back into the lamp | 4 drops lay on the leaf for 8 |

If nothing is rooted where that willow stood, nothing passes. The leaf carries on.

## The town

Each world has its own town of four people, with room for more. It starts when the lessons end, and a town nobody touches
feeds itself for at least a month of nights while its water is good. Every night, in this order: people work, explorers
look for whoever is missing, the hurt mend, everyone eats one meal, the fish breed, and the boat comes or doesn't.

**Fish** breed from the fish that are left. The number born is the stock times 1, 2 or 3, divided by 10, rounded down. The
multiplier comes from the keeper's own work: at the coast from how many plots of the bank have roots, at the reef from how many kelp beds
got the light the town breathes by. A line takes 2. A net takes 5 and kills 3 young that nobody eats.

**Gardens** give 3 meals at the coast if the farm was watered. At the reef they give 1, or 3 if fed 4 grains of the soil
caught in the silt trap, which can be used once.

**People** who go without supper cannot work the next night and cannot help their keeper: 5 grains of oil or 8 of warmth
each. Anyone is good at a job once they have done it under two different kinds of tide. Skill gets one more meal or one
more night's work out of the same job. It never takes more fish.

**Tools** cost 2 timber and 2 nights at the bench, and last 6 uses. The coast's winch frees a grounded boat after 3 beats
of light and burns 4 oil. The reef's screen keeps the intake clear for a night and costs 16 warmth.

**Needs** are worked out from what the town lacks, never stored as tasks. However a lack is met, the need is gone.

**Trade.** Every second night a boat names two swaps. What is agreed is put aside at once, so it cannot be promised twice. One boat
in six never arrives, and the goods go back on the shelf. One that does arrive scares off 2 fish.

## Seasons

After six nights a keeper may hand their world on. The next one has new waters and a new town, and gets at most one thing: a finished
tool with the uses it has left, one person's craft, or one mark from the old keeper's own journal. The rules never change between
seasons, so whatever two keepers have come to mean by a light or a shower is a custom and not a law.

A linked pair can have another season together, but only after the reveal and only if both ask. Their seats then open a
new pair of worlds and the old pair is deleted from the server. The server works out what can be handed on from the town
it holds. The journal and its marks never leave the device.

## Weather is independent

Natural rain, wind, daylight and swell are worked out from the session seed and the tide number alone, and so is the beat each storm breaks. No player action is an
input, so nothing anyone does can change them.

## Lessons

A new keeper starts with seven lessons on the coast or six on the reef, listed in the rule file. Each names the mechanics in play. The
rest are switched off in the simulation, not just hidden on screen: before oil is taught the lamp burns free, before
heat is taught the lens stays cold. A lesson ends as soon as its jobs are done. Full nights always run the whole tide.
