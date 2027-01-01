/** FNV-1a. Used for seeding and for state fingerprints, never for security. */
export function hash32(text: string, basis = 0x811c9dc5): number {
  let hash = basis;
  for (let i = 0; i < text.length; i++) {
    hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  }
  return hash >>> 0;
}

export type Stream = (low: number, high: number) => number;

/**
 * A named stream of whole numbers. Each name gives an independent sequence, so drawing more wind can never
 * shift the rain. Integer maths only, so every device gets the same weather.
 */
export function stream(seed: string, name: string): Stream {
  let state = hash32(`${seed}/${name}`);
  return (low, high) => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return low + (((mixed ^ (mixed >>> 14)) >>> 0) % (high - low + 1));
  };
}

/** JSON with sorted keys, so equal states always produce equal text. */
export function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, node: unknown) =>
    node && typeof node === 'object' && !Array.isArray(node)
      ? Object.fromEntries(Object.entries(node).sort(([a], [b]) => (a < b ? -1 : 1)))
      : node,
  );
}

export function fingerprint(value: unknown): string {
  const text = canonical(value);
  return [hash32(text), hash32(text, 0x9e3779b9)].map((n) => n.toString(16).padStart(8, '0')).join('');
}
