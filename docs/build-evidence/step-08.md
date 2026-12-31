# Step 08: one loop, from the river bank to the reef and back

Bank, soil, kelp, air, dive, warm water, rain, bank. The rules are in [`laws.md`](../laws.md#the-river-bank).

- The coast has a river bank with four willows, an old pier and a ferry that springs a leak. The wood to mend her comes
  from one or the other.
- Storms break once a tide. A bare bank turns the river brown, and 4 seconds later the reef's west kelp silts up.
- The reef has a silt trap. A choked intake now stops the vents, so a dive opens the way for rain again.
- Each world has one new lesson. Both keepers can count what they have: timber, light and silt are shown as numbers.

## Tested

`tests/integration/bank.test.ts` plays linked pairs that differ only in the choice being tested:

- The storm's 8 units split 4, 2 and 2 whatever is left of the bank.
- Willows standing, 4 usable units. Two felled, 2. With the trap, 3, which is one short of a dive. One more unit of lamp
  light, which costs the coast exactly one unit of oil, makes it 4. So does the stored reserve.
- Every grain of soil lands exactly 8 beats after it left. With no river there is none.
- Trapped soil is counted once and leaves once.
- Rain from the reef regrows the bank. Without it the bank stays bare.
- 12 seeds, three nights each, three ways: pier, willows, and never mending the ferry. The third night was won in all 36.

The books balanced on every beat of every linked run.

The two worlds were also played through every lesson and at least one full night in Chrome with real pointer events, at
390 by 844, with no page errors. `tests/e2e/storm.mjs` shows the same storm over a whole bank and a bare one.

## Fixed on the way

A random test of very short drags failed about one run in several. Whole-number distances bend such a drag by up to a
tenth, which the test did not allow for. The rule is unchanged.

## Not done, and not claimed

- No person has yet been watched working out where the silt comes from.
- No real phone has run it.
