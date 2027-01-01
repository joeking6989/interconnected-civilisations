# Ready to launch?

Checked on 2 January 2027. "Done" means it was run here and the evidence is linked.

| What                    | State | Evidence or what is missing                                                                             |
| ----------------------- | ----- | ------------------------------------------------------------------------------------------------------- |
| Plays from start to end | Done  | Every lesson of all four worlds has been finished by a script with a real pointer in a real browser     |
| Same night, same result | Done  | Every world replays exactly from its seed and the keeper's hands                                        |
| Books balance           | Done  | Every grain is checked on every beat of the property tests                                              |
| Keyboard, small screens | Done  | [`step-26.md`](build-evidence/step-26.md)                                                               |
| Privacy and safety      | Done  | [`safety.md`](safety.md). Not reviewed by anybody outside Noct-Tech                                     |
| Backup and restore      | Done  | Restored after the server was killed and its file deleted. See [`operator-guide.md`](operator-guide.md) |
| Load                    | Done  | 200 pairs take 64 ms of each 500 ms beat on 2 cores, without the network                                |
| Licences                | Done  | [`third-party.md`](third-party.md). `npm audit` found nothing on 2 January 2027                         |
| Frame rate on a phone   | Open  | Drawing cost is well inside the limits we set. No frame rate has been measured on a phone               |
| Screen readers          | Open  | Menus, cards and pages have names and an order. What happens in the water and the sky is not spoken     |
| People feel each other  | Open  | [`study.md`](study.md). It has not been run                                                             |
| Somebody else's game    | Open  | [`sdk.md`](sdk.md) works with our own Paper Boat. No other studio has tried it                          |
| Support                 | Open  | There is nowhere yet for a player to ask for help                                                       |
| Price, final name, date | Joe   | His decisions. Nothing in the game assumes any of them                                                  |

## Do we need a blockchain?

No. One would help if several operators who don't trust each other had to agree on one history. There is one operator. Where
another game does need to trust something, an effect is signed and anyone can check it with the published key, which costs
nothing to run. Look again only if independent operators start keeping worlds for each other.
