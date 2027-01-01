# Step 11: an agent on the server that reads through a connector

**Status: the code is built and tested. The Sprite and its GitHub connector have not been proven yet.** The Hack-mas
rules need both, so nothing may claim them until the last section of this page is filled in.

## How it works

- In a shared world, each keeper's scientist now runs on the server beside that world. It watches only what its own
  keeper's screen was sent, writes each prediction down first, scores it, and remembers across restarts.
- It can suggest an experiment. It cannot act, and it cannot reach the other keeper.
- It works from a field guide to the shore's ordinary weather. Inside a Sprite the server asks `sprite-env connectors
  find github` for the gateway, then reads one named file at one named ref through it. The gateway adds the credential, so
  this program never holds one.
- The guide is text from outside, so every field is checked and unknown ones are refused. All it can change is how the
  scientist divides up a tide. A new version makes every earlier test count for nothing until it is done again.
- `GET /api/guide` says which guide is in use and where it came from: `connector`, `saved` (the last one that was read) or
  `packed` (the one that ships with the game). It never calls a saved or packed guide a fresh one.
- Playing alone, the scientist still runs on the player's own device and sends nothing.

## Tested

- `tests/integration/library.test.ts` reads through a local stand-in for the gateway. It asks for exactly the one file and
  sends no credential. It falls back to the last good copy after a refusal or a restart, and says so. It refuses text that
  is not a guide, one with extra instructions in it, and one with impossible numbers.
- `tests/integration/room.test.ts`: the server's scientist carries its tests across a restart, learns nothing from the
  other seat, does nothing by itself, leaves nothing behind when turned off, and starts again when the guide changes.
- `tests/e2e/linked.mjs`: both browsers received their own notebook from the built server.

## Still to prove, on the real Sprite

1. `sprite-env connectors find github` shows `"match": "connected"`.
2. `GET /api/guide` shows `"source": "connector"`, with a `revision` equal to `git rev-parse <ref>:<path>`.
3. Changing the guide's version in the repository changes `/api/guide` within 5 minutes, and older tests are marked as
   needing to be done again.
4. With the connector switched off, the game still plays and `/api/guide` says `saved`.
5. After the Sprite restarts, the same world and notebook come back.
