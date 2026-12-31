# Step 06: the server that keeps shared worlds

One Node process, one SQLite file. It holds the only real copy of a shared pair. Players send what their hand is
doing, and it sends back what their own instruments can show.

## How it works

- **Getting in.** Opening a pair or joining one takes an explicit yes to plain terms. The opener gets a seat and a
  one-use invite that lasts a day. The invite travels after the `#` in a link, so it never reaches a server log, and
  the page wipes it from the address bar at once.
- **Seats.** A seat is a random 256-bit token. The database keeps only its hash. It is sent in the first message, never
  in an address, and lapses a week after it was last used.
- **Beats.** The server keeps time and applies hands and button presses in the order they arrive. A beat is written to
  disk in one transaction before anybody is told about it.
- **Presses.** Each has its own id. Sending it again, even after reconnecting or a restart, gets the first answer back
  and costs nothing more. One decided more than 8 beats ago is refused as stale.
- **Being away.** After 4 seconds of silence a keeper counts as away. Their world stops where it is. It never plays on
  without them and never catches up in a rush. Every beat is numbered, so a gap can be seen.
- **Stopping.** Either keeper can end the sharing for good. The other is not told.

## Tested

`tests/integration/room.test.ts` and `tests/security/seats.test.ts`, 30 tests, plus `tests/e2e/linked.mjs`, which plays
two separate Chrome sessions against the built server:

- Each session gets only its own world. Nothing sent to either one names the other world, the seed or a transfer.
- A repeated press gets the same answer after a reconnect and the water is spent once.
- A guessed seat, an invite used as a seat, the other side's action, malformed or oversized messages, floods, another
  site and an unknown path are all refused.
- After a restart the state is identical to the last saved beat, and replaying the saved inputs from the start gives
  that same state. In the browser the next beat after a restart was the next number.
- If a beat cannot be saved, it did not happen: everyone is hung up on and comes back to the last saved beat.
- Three requests for one invite at the same moment: one seat, two refusals.
- No seat or invite appeared in any address either browser requested, or in the server's output.
- `npm run check` now also starts the built server and asks it for the game. The first linked run found that the built
  server could not start at all, which no other check would have caught.

## Not done, and not claimed

- It has only run on this machine. There is no public address, and it has not been behind a proxy.
- It has not been tested under load. It is one process by design, and the limits (500 pairs, 20 requests at once from one
  address) are guesses.
- There is no observer path of any kind. The plan allows an internal one, off by default. It can wait for the Reveal.
- `node:sqlite` is still marked experimental in Node 22.
- Solo worlds still live in the page and are lost when it closes.
