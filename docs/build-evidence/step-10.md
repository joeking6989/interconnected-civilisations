# Step 10: a private scientist for each keeper

Since step 11, a shared world's scientist runs on the server. This page describes solo play.

`packages/scientist` watches one keeper's own screen and tests three explanations for the rain or light it sees: weather,
a fixed cycle, or something that follows what this keeper sent out. It uses no language model.

1. **Observe.** One sighting a beat, taken from the same view the screen is drawn from.
2. **Compare.** Before each 12-second test it fixes every theory's numbers. It then scores each beat as it lands.
3. **Experiment.** It suggests whichever of two small things, sending an uneven rhythm or sending nothing, the theories
   disagree about most. The keeper has to agree, and then has to do it. It cannot act.
4. **Remember.** Kept on the keeper's own device, and only between visits if they ask.
5. **Revise.** Any test can be struck out, and everything it said goes with it. A new field guide makes every old test
   count for nothing until it is done again.

It never says that anyone is there. The strongest thing it can say is that rain tends to change a certain time after you
have lit deep water. It will not say that much until it has also watched a stretch with nothing sent.

## Measured

`tests/unit/scientist.test.ts`, 40 seeds, five tides each, over the game's real natural rain. The answering neighbour is a
scripted fixture that replies to about 8 signals in 10, 4.5 seconds later.

| Situation                              | Result                                          |
| -------------------------------------- | ----------------------------------------------- |
| Weather only, keeper signalling a lot  | 0 of 40 mistaken for an answer                  |
| Signals answered                       | 40 of 40 worked out                             |
| Average miss per test, 1,600 tests     | Scientist 1.21 beats, plain running record 2.80 |
| Signals answered, never a dark stretch | 0 of 40 called an answer                        |

- Showers that merely followed the signals for four tides lost ground once the keeper went dark and they kept coming.
- A test with a missed beat is thrown away. Missing time is never counted as quiet.
- Two scientists share no memory, and nothing they write contains a seed, a route or a system event.

`tests/e2e/notebook.mjs` pressed every button in Chrome. Nothing was stored until asked, and it was gone when asked.

## Not done, and not claimed

- The fixture answers far more reliably than a person would. How it does with real neighbours is unknown.
- Whether the notebook helps a person, or spoils the mystery, has not been tested with anyone.
