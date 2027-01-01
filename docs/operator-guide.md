# Running Holobiont

| To do this                | Do this                                                                              |
| ------------------------- | ------------------------------------------------------------------------------------ |
| Check it is up            | `GET /health` gives the exact commit. `GET /ready` says if shared worlds can be kept |
| Back up shared worlds     | `node scripts/backup.mjs <DATA_FILE> <new file>`, with the server running            |
| Restore                   | Stop the server, put the copy at `DATA_FILE`, delete its `-wal` and `-shm`, start    |
| Go back a version         | Check out the earlier commit, `npm ci --include=dev && npm run build`, restart       |
| See which guide is in use | `GET /api/guide`. `connector` is fresh, `saved` is an earlier copy, `packed` is ours |

Run one server process for each data file. Shared worlds are deleted 14 days after they were last played. Invites last a day.
An open seat is a secret: whoever has the link can play it. The log never holds one.

## Before an update

- A change to `rules/` retires every shared world played under the old rules when the server starts, because they could no
  longer be replayed. Say so before you do it.
- The data file also holds the key that signs weather for other games. Keep backups as private as the file itself. If it
  is lost, the server makes a new one and other games have to be linked again.

## What it uses

| What                             | Measured                                                                 |
| -------------------------------- | ------------------------------------------------------------------------ |
| First visit                      | 255 KB of game, from 918 KB before squeezing, and 57 KB of fonts         |
| A pair, each player, for an hour | About 0.8 MB sent, from about 11 MB before squeezing (two-minute sample) |
| A pair on disk, for an hour      | 2 MB                                                                     |
| The processor, for 200 pairs     | 64 ms in every 500 ms, on one of 2 cores                                 |

Multiply these by your host's own prices. No price is written here because they change.

## Practising a restore

Done on 2 January 2027 with the built server: a pair played for two minutes, the worlds were backed up while it ran, the
server was killed, its data file deleted, and a new one started on the copy. The keeper came back to beat 240 with the
same link, having last seen 239. Do it again after any change to what is saved.

Settings are in [`.env.example`](../.env.example). Running on a Sprite is in [`sprite.md`](sprite.md).
