# Step 05: the reef keeper's rescue

A second, different game. The coast leads things with light. The reef pushes them with water.

## What works

- **Direct control.** Press behind a bubble and drag. The drag's direction aims the current, and its length opens the
  gate: under 200 units it is gentle and costs 1 warmth a beat, over that it is strong and costs 2.
- **Everything moves something real.** Light and silt meet on the kelp beds grain for grain. What gets through
  becomes air, air rides in bubbles, and homes fill by exactly what a bubble carried. All of it is double-entry.
- **Different ways to win, with different costs.** Over 30 seeds and 4 nights, scripted keepers who used strong
  drags, gentle drags, or the reserve kept both homes on 118, 120 and 120 of 120 nights. Gentle drags and the
  reserve leave more warmth. The reserve stirs silt onto both beds.
- **Doing nothing loses.** 0 of 120 nights with the sluices shut.
- **Failure and recovery.** A home that goes dark wakes when it is filled. A diver swept off the intake loses the
  air, comes home safe and can go again. Coral holds a bubble until a current works it loose.
- **Five short lessons,** one or two new things each: first bubble, two homes and coral, silt, warmth and the
  reserve, the dive. Mechanics that have not been taught are off in the simulation.
- **In the browser,** `tests/e2e/play.mjs reef evening 1` learned all five lessons and kept two full nights with real
  pointer events at 390x844, following only the guide in the first lesson. No page errors. The lessons also ran at
  360x640. The coast was replayed the same way after its code moved, lessons and one night, no page errors.

## Changed along the way

- The first layout was wide and sat in a thin band across a phone. The reef is now narrower and drawn about a third
  larger. The balance figures above are for the narrow layout.
- Diving every other night costs a scripted keeper homes: 20 of 30 on the fourth night, against 30 of 30 without.
  The dive is a real gamble, not a chore.

- Scenery that never moves is joined into a few pieces. The coast went from 254 draw calls a frame to 60 and the reef
  from 306 to 53, with no visible change.

## Not done, and not claimed

- When this was written no person had played the reef, and no frame rate has been measured on a real phone.
- The vents near the surface do something only when another world is linked. That is step 07.
