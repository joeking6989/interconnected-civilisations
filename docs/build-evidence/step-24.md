# Step 24: machines, kept apart and labelled

| What had to be true                    | Where it is shown                                                                                                  |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| People, mixed and machine-only places  | `safety.md` says what each is. A pair's kind is saved when it is opened and survives another season                |
| No machine ever passes for a person    | `regions.test.ts`: the first message of every visit says so, for every side, and never for people                  |
| A machine really keeps its world       | With nobody in the seat, the machine's reef fills its nursery on the first night                                   |
| Opting out works                       | After leaving, nothing more crosses. The one person can see the reveal as soon as they ask                         |
| One failure stays one failure          | A pair whose books are destroyed is hung up on. The next pair does not miss a beat                                 |
| Nobody can be counted in or out        | `/api/regions` gives "none", "under ten", "under a hundred" or "a hundred or more"                                 |
| Machine-only worlds cost nothing unseen | They stop a minute after anybody last looked                                                                      |

## Load, measured on this machine (2 cores), with every beat written to disk

| Pairs                    | A beat for all of them | Worst in twenty | Each pair |
| ------------------------ | ---------------------- | --------------- | --------- |
| 40 of people             | 13 ms                  | 22 ms           | 0.33 ms   |
| 200 of people            | 64 ms                  | 88 ms           | 0.32 ms   |
| 400 of people            | 134 ms                 | 171 ms          | 0.34 ms   |
| 200 beside a machine     | 134 ms                 | 227 ms          | 0.67 ms   |

A beat is 500 ms, and the server refuses to open more than 500 pairs. Run it again with
`PAIRS=200 npx vitest run tests/capacity`, adding `BESIDE=machine` for the last row. This leaves out the network and the
sockets, and says nothing about a smaller host.

There are no follower counts, scores or lists of people, and nothing here needs one.
