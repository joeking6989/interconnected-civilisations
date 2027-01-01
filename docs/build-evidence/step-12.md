# Step 12: two keepers, one visitor in both seats, and the Reveal

There are three ways to play, and each says which it is: alone, both sides on one device, or shared with one person by
invite. Nothing ever stands in for a missing person.

**The Reveal.** Both keepers have to ask. The first to ask is told only that they asked, and the other is told nothing.
Once both have, the sharing ends and both see the same list: what crossed, when, how long it took and whether it landed.
For the last eight passages the same night is played again without that one thing, and the difference is shown.

It is worked out by replaying what each keeper did from the start. If the replay does not end in exactly the worlds that
were saved, it says so and shows nothing else.

## Tested

`tests/integration/reveal.test.ts` and `room.test.ts`:

- A busy pair, two nights, bank bare, one keeper away for 39 beats, sharing stopped at the end: replayed exactly.
- Removing one four-beat hold of the lamp took exactly 4 grains of light from one bed and nothing from the other.
- Light that nobody was there to receive is listed as lost, and changed nothing.
- A saved world that was altered is caught.
- A keeper who was away finds the Reveal waiting, and it does not change afterwards.

`tests/e2e/linked.mjs`, two separate Chrome sessions and the real server: 24 checks passed. The Reveal listed 18 beats
crossing and the database held 18.

Replaying a two-hour pair took 1.4 seconds on this machine. Other pairs on the same server wait while that runs.

## Study controls

`packages/reveal/src/controls.ts` holds a recorded neighbour, who cannot respond, and a frozen rule that answers light
with rain. Seats are assigned in balanced blocks and scorers see only a label. Over 12 seeds and five nights each:

| Neighbour        | Beats of rain sent | Scientist called it an answer |
| ---------------- | ------------------ | ----------------------------- |
| Recorded         | 1,359              | 1 of 12                       |
| Frozen responder | 1,358              | 12 of 12                      |

So the scientist can tell a neighbour who responds from one who does not. It **cannot** tell a person from a simple rule,
and the game never claims it can.

## Not done, and not claimed

- No study has been run and no person has taken part in one.
- Two real phones have not been used.
