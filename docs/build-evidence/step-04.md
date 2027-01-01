# Step 04: the surface keeper's rescue

Tested in headless Chrome with a software renderer, at 390x844, 360x640 and 1280x720.

## What works

- **Direct control.** Hold and drag the lamp. A helmsman steers for light that lands within sight of the boat,
  trusts it for 3 more beats once it goes out, then drifts. The light lands exactly under the finger.
- **A whole tide in the real client.** `tests/e2e/play.mjs coast`, seed `evening`, using pointer and button
  events only: skiff home at beat 53, ferry home at beat 153, scout finished at beat 156, all three districts met
  when the tide turned, no page errors. It ran at real speed.
- **Scripted keeper, 12 seeds, 3 tides each:** every district kept awake on every tide.
- **A lamp left dark, 12 seeds:** no boat gets home, and the quay and lofts go dark.
- **Real costs.** Landing the ferry and working the scout leaves less lamp oil on every seed tested. The lens
  overheats, refuses to light, then relights once cool. Narrow and broad beams give different results.
- **Failure and recovery.** A grounded boat loses one crate and can be worked free with 6 beats of light. A dark
  district wakes for one timber, and driftwood always supplies one if there is none left.
- **Cargo is counted once.** Crates used, stored, lost, traded and aboard always equal crates sent.
- **Production build over `npm start`:** a held touch spent oil and warmed the lens, and releasing it stopped both.

## Not done, and not claimed

- When this was written no person had played it. The plan's "fresh player" test is open.
- No frame rate or input delay has been measured on a real phone. The software renderer cannot stand in for one.
- No reduced-motion or sound-off playthrough by a person.
- Light sent into the deep channels is paid for and recorded, but goes nowhere until step 07.
- The world lives in the page. Closing it loses the settlement until step 06 adds saving.

## Second pass: lessons

The first build put every gauge and button on screen at once and never said what the goal was. A new player could
steer the light but could not tell what to do with it. Now:

- Six short lessons add one or two mechanics each: lamp, farm and clock, heat and beam width, ferry and oil, scout
  and repair, salt. Gauges and buttons stay hidden until their lesson. Time stops while a card is being read.
- The first lesson marks a safe path and a ring to hold, and its clock waits for the first touch.
- The simulation itself holds back anything not taught yet, so it can neither help nor hurt. A missed lesson comes
  round again and never puts the town out.
- A plain list of tonight's jobs replaces the district status line. Each full night ends on a card that says what
  happened.
- Each night's report records what the light was spent on: skiff, ferry, wreck, deep water or nothing.

Tested:

- 12 seeds: every lesson passed first time by the scripted keeper, with the books balanced on every beat.
- In the browser at 390x844: all six lessons and one full night. In lesson 1 it followed only the ring on the water.
- At 360x640 with real touch events: followed the ring, hit a rock on purpose, worked free, let the tide run out and
  was offered the lesson again. Every card fits.
- That touch test caught a fault. The light was drawn above the finger, so on a small phone a player holding the ring
  exactly as told sent the boat out to sea. The offset is gone.

Still open: nobody new to the game has been watched learning it from these lessons.
