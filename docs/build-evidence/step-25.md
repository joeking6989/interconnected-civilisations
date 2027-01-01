# Step 25: weather for other games

| What had to be true                           | Where it is shown                                                                                                 |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| A bounded, versioned contract with no content | `sdk.md`. An extra field of any kind makes an effect malformed                                                    |
| Tampering                                     | `sdk.test.ts`: changing any signed part, or signing with another key, is refused                                  |
| Duplicates                                    | The same effect is taken once, even when two copies arrive at the same moment                                     |
| Expiry                                        | Late, early and wrongly addressed effects are refused                                                             |
| Flooding                                      | A game takes no more grains a minute than it allows, however genuine                                              |
| The other game is whole without it            | `tests/e2e/paper-boat.mjs`: it plays unlinked, feels the lighthouse once linked, and carries on after the server is killed |
| Only the keeper's own doings leave            | `feeds.ts` lists what may. Anything that would show somebody else is there is left out                            |
| The keeper is in charge                       | `feeds.test.ts`: no code, an old code and a stopped feed all get the same answer, and no other address is open    |

## Still open

The plan asks for an independent studio to bring an effect into a different game engine. Nobody outside Noct-Tech has done
that. Paper Boat was written here, so it shows the contract can be used and not that anybody wants it.
