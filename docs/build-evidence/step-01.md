# Step 01: scaffold

Environment: Node 22.24.0, npm 10.9.9, Linux x64.

- `npm ci`, `npm run check` and `npm start` work. CI runs the same `npm ci` and `npm run check`.
- `/health` returned the version and the exact commit, marked `-dirty` because the tree had uncommitted work.
- `PORT=abc` stops the server with exit code 1 and a plain message. Default bind is 127.0.0.1.
- Path traversal, malformed paths and non-GET requests are refused (`tests/integration/server.test.ts`).
