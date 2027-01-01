# Step 26: checks before a launch

| What had to be true             | Where it is shown                                                                                                                      |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Playable without a pointer      | `tests/e2e/access.mjs`: with only Tab, Enter, arrows and space, it opens the lighthouse and brings the first boat home                 |
| Everything fits a small screen  | The same script opens every world's card, play screen, notebook and town at 390x844, 320x568 and 844x390. Controls are named, big enough to hit and not cut off, and words stand out |
| Focus goes where it should      | A card takes the keyboard when it opens and hands it back to the world when it is put away. Hidden buttons can't be reached            |
| Players are told what is kept   | "What it keeps" on the title, in plain words                                                                                           |
| It loads on a slow phone line   | 918 KB of game became 255 KB, and a shared hour about 11 MB became about 0.8 MB (`operator-guide.md`)                                  |
| A lost server can be brought back | Practised with the built server. `operator-guide.md` says how and what happened                                                      |
| Nothing we depend on is known to be unsafe | `npm audit` found nothing on 2 January 2027                                                                                 |
| The open questions are written down | `launch.md`, and `study.md` for the ones only people can answer                                                                    |

## What these checks found

- Put-away buttons for sound and the menu could still be reached with Tab. Now they can't.
- Opening a card didn't always give its button the keyboard. Now it does.
- On a phone held sideways the title ran off the top, where nobody could scroll to it.
- An oversized message was refused without the reason once messages were squeezed. The reason is back.

## Cost to draw, one minute of each world at 390 by 844

| World | Draw calls | Triangles | Script time, p95 | p99    |
| ----- | ---------- | --------- | ---------------- | ------ |
| Coast | 99         | 32,688    | 1.5 ms           | 3.0 ms |
| Reef  | 63         | 24,820    | 1.2 ms           | 3.0 ms |
| Sky   | 44         | 3,922     | 0.7 ms           | 2.4 ms |
| Leaf  | 34         | 5,386     | 0.7 ms           | 2.5 ms |

The limits are 200 calls, 250,000 triangles and 8 ms.

## Not done, and not claimed

The human studies, a frame rate on a phone, an outside review, and anything for somebody who can't see the screen beyond the
menus and pages.
