# Step 02: the laws

- `rules/tide-family-v1.json` is pinned by SHA-256. A test fails if the file changes and the hash does not.
- 14 invalid rule files are refused: missing or unknown units, wrong unit on a route, extra routes, zero,
  negative or fractional delays, endless holds, negative or overfull stores, storm water that does not add up, a
  lens that could never relight, a coast that could not survive alone, a blocked harbour.
- Timing: light accepted at beats 0, 1, 4 is due at 4, 5, 8. Pump at 10, 11, 14 is due at 16, 17, 20. The light
  case is also run through the real coast simulation.
- The blueprint's silt example holds exactly: spare oxygen 2, 0, 1, 2, 2 for its five cases.
- Rain and wind are identical for an idle keeper and a busy one on the same seed.

Not done: the values are a candidate. They were balanced with a scripted pilot, not with people.
