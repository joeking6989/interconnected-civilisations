# Running on a Fly.io Sprite

The competition entry runs this way at https://holobiont-cauom.sprites.app. Leave that one on the commit it was entered
with. The commands come from Fly's documentation for
[services](https://docs.sprites.dev/concepts/services/) and
[connectors](https://docs.fly.io/sprites/sprites-2/connectors).

Needs Node 22 and a copy of this repository, with its git history, inside the Sprite.

1. Inside the Sprite, from the repository:

   ```sh
   npm ci --include=dev && npm run build
   sprite-env services create holobiont --cmd "$PWD/scripts/start-on-sprite.sh" --dir "$PWD" --http-port 8080
   ```

2. In the Fly dashboard, connect GitHub for this Sprite. Tick Sprite access, allow only
   `/repos/joeking6989/interconnected-civilisations/contents/packages/scientist/guide/local-ecology.json`, read-only, and
   press Save.
3. Inside the Sprite, check it:

   ```sh
   sprite-env connectors find github                  # match should be "connected"
   sprite-env services restart holobiont
   curl -s localhost:8080/api/guide                   # source should be "connector"
   git rev-parse HEAD:packages/scientist/guide/local-ecology.json   # should equal revision
   ```

4. To let anyone open the game, from outside the Sprite: `sprite config update --url-auth public`.

Shared worlds, notebooks and the last guide that was read are kept in `~/holobiont-data`. Run one copy of the service only.
What has been proven is listed in [step 11](build-evidence/step-11.md).
