# Step 07: one keeper's work becomes the other's weather

- Light held on a deep channel off the coast lands on the paired kelp bed 4 beats later.
- Warm water pushed up a reef vent falls as rain on the paired side of the coast 6 beats later. The west side waters
  the farm. The east side fills the barrel.

The sender pays for it locally. The receiver sees more light or more rain, added to whatever the weather was already
doing. Nothing says that anybody sent it.

## Tested

In the simulation, `tests/integration/link.test.ts`:

- The blueprint's example, 0 1 4 one way and 10 11 14 the other, arrives as 4 5 8 and 16 17 20.
- 40 random rhythms in both directions at once: every accepted beat has exactly one effect, on the right beat.
- Steering at the other channel moves the effect to the other bed.
- 100 beats of light with an idle reef: the reef sends nothing back.
- Both ledgers stay balanced while two scripted keepers play at once for two nights.
- A linked keeper whose neighbour never appears has exactly the same night as someone playing solo.

Through the server, `tests/integration/room.test.ts`:

- Effects due while a keeper is away are lost, and are never delivered late or together.
- Stopping while light is on its way loses that light. Both worlds carry on.

In two real browsers, `tests/e2e/linked.mjs`:

- A rhythm made up fresh on each run, tapped with real pointer events, reached the other browser on exactly the right
  beats. Across two runs on this machine the worst arrival was 149 ms from when it was due, against a target of 500.
- Warm water pushed up a vent showed as rain in the other browser on the right beats.
- After "Stop sharing for good", more light on the same channel moved nothing.

## Trying it alone

"Try both sides on this device" runs the same exchange on one screen with a button to swap seats. It is labelled as one
person playing both sides. It runs without a server.

## Not done, and not claimed

- No two people have played it on two phones, and no real network has carried it.
- Whether anyone can tell the neighbour's light from the weather has not been tested with a person.
- The two worlds do not yet share the bank, silt and storm chain. That is step 08.
