import { z } from 'zod';
import guideFile from '../guide/local-ecology.json';

// The page forbids code made from text, which Zod would otherwise try for speed.
z.config({ jitless: true });

/**
 * A field guide to one shore's ordinary weather. It may come from outside the game, so nothing in it is trusted: every
 * field is checked, unknown ones are refused, and the only thing it can change is how the scientist divides up a tide.
 */
const GUIDE = z.strictObject({
  title: z.string().min(1).max(80),
  version: z.string().regex(/^\d{1,4}\.\d{1,4}\.\d{1,4}$/),
  dated: z.iso.date(),
  partsOfTide: z.int().min(2).max(12),
  about: z.string().max(400),
});
export type Guide = z.infer<typeof GUIDE>;

/** Reads a guide from text, or returns null if it is not exactly what a guide should be. */
export function readGuide(text: string): Guide | null {
  try {
    return GUIDE.parse(JSON.parse(text));
  } catch {
    return null;
  }
}

/** The guide that is packed with the game, for when no newer one can be read. */
export const HOME_GUIDE: Guide = GUIDE.parse(guideFile);
