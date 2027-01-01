# Letting another game feel the weather

A keeper can give one other game a code. That game then hears what the keeper's world sends out: light, water, soil and
warmth, a grain at a time. It hears nothing about anybody else, and nothing that happens in it ever comes back.

The module is `dist/sdk/holobiont-sdk.js` after a build: one file, no dependencies, for a browser or Node 22.

```js
import { listen } from './holobiont-sdk.js';

const feed = listen({
  server: 'https://your-holobiont-server/',
  code, // what the player pasted in
  onEffect: ({ kind, place, grains }) => {
    if (kind === 'light') lanterns.brighten(grains * 0.25); // what a grain is worth is your game's business
  },
});
feed.stop();
```

`listen` never throws. If the server is gone, the code is wrong or the answer is nonsense, `onEffect` is simply never called,
and it tries again later, up to a minute apart. Make your effects fade by themselves, and your game needs no other fallback.

## The contract, version 1

```json
{
  "effect": {
    "contract": 1,
    "id": "0d3c…",
    "kind": "light",
    "place": "west",
    "grains": 1,
    "issued": 1800000000000,
    "expires": 1800000030000,
    "to": "22 characters"
  },
  "signature": "Ed25519, base64url"
}
```

| Part      | Rule                                                                                            |
| --------- | ----------------------------------------------------------------------------------------------- |
| contract  | Must be 1. A reader refuses any other number                                                    |
| kind      | `light`, `water`, `soil` or `warmth`                                                            |
| place     | `west` or `east`                                                                                |
| grains    | A whole number from 1 to 8                                                                      |
| times     | Milliseconds since 1970. Never more than 30 seconds apart                                       |
| to        | The inbox's address, which is a hash of its code. The code itself is never written in an effect |
| signature | Over the fields above, in that order, as one JSON array                                         |

An `Inbox` refuses anything malformed, altered, signed by anyone else, late, early, meant for another inbox, seen before, or
past its limit of 120 grains a minute, which a game can lower. Any extra field makes the whole effect malformed, so there is
no way to send text, code or anything about a person.

## Two addresses

- `GET /api/effects/key` gives the public key, and needs nothing.
- `GET /api/effects` with `Authorization: Bearer <code>` gives `{ "effects": [...] }`, each only once.

These are the only addresses another site may read. The code is never put in an address. A keeper can stop a feed or replace its
code at any moment, and the old code stops working at once.

`examples/paper-boat` is a whole game that uses it. It has its own rules and drawing and shares no other code with Holobiont.
