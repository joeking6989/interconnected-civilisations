# Step 09: the second tide

The first full tide is clear on both sides. From the second, one side silts up, chosen by the session seed. A linked pair
now shares that choice, so the coast sees brown water over the same bed the reef sees buried. Everything else about each
world, its wind, rain, daylight and storms, still comes from its own seed.

## Tested

`tests/integration/tides.test.ts` uses 100 recorded seeds, `sweep-0` to `sweep-99`. None were swapped out.

| Check                                                              | Result     |
| ------------------------------------------------------------------ | ---------- |
| Coast won alone, three nights in a row                             | 100 of 100 |
| Reef won alone, three nights in a row, by at least one simple plan | 100 of 100 |
| Linked pair, both keepers playing, bank left bare: books balanced  | 25 of 25   |
| Same seed gives the same tides                                     | 100 of 100 |

- Both second tides turn up: between 30 and 70 seeds in the hundred get each.
- An answer that worked stops working for a reason both keepers can see. The same rhythm on the same bed brought less
  usable light on the second tide in 25 of 25 pairs. Moving it to the other bed won back 4 units every time.
- The night's report now says which side has turned brown.

The keepers in these runs are scripts that read only what is on screen. They show the nights can be won. They say
nothing about whether people will win them.

## Nothing is assigned

The game never says a neighbour is there, never suggests a pattern and never scores one. Waiting, answering differently
and ignoring it all to rescue your own town are equally allowed.
