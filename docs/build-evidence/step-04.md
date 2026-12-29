# Step 04: the surface keeper's rescue

Tested in headless Chrome with a software renderer, at 390x844, 360x640 and 1280x720.

## What works

- **Direct control.** Hold and drag the lamp. A helmsman steers for light that lands within sight of the boat,
  trusts it for 3 more beats once it goes out, then drifts. On touch the light lands 64 px above the finger.
- **A whole tide in the real client.** `tests/e2e/play-coast.mjs`, seed `evening`, using pointer and button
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

- No person has played it yet. The plan's "fresh player" test is open.
- No frame rate or input delay has been measured on a real phone. The software renderer cannot stand in for one.
- No reduced-motion or sound-off playthrough by a person.
- Light sent into the deep channels is paid for and recorded, but goes nowhere until step 07.
- The world lives in the page. Closing it loses the settlement until step 06 adds saving.
