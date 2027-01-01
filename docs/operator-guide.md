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

Settings are in [`.env.example`](../.env.example). Running on a Sprite is in [`sprite.md`](sprite.md).
