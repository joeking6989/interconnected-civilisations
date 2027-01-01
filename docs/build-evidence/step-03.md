# Step 03: simulation and ledger

- Double-entry ledger. Every unit nets to zero across all accounts, and only outside accounts may go negative.
- Property tests with random input, up to 520 beats per run:
  - 60 runs: books balanced on every beat, no stock below zero, lamp, cistern and store within capacity.
  - 25 runs: the same input gives the same fingerprint.
  - 25 runs: sending every intent twice gives the same result as sending it once.
- Malformed input is refused and changes nothing. A step never edits the state it was given.

Not done: transfers in flight and their expiry arrive with the exchange in step 07.
