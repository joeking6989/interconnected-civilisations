import { tideFamily, type HeldRoute, type RouteName } from '@holobiont/rules';

export interface Hold {
  /** Beats of continuous use so far. */
  readonly held: number;
  /** Beats left before the source can be used again. */
  readonly recovering: number;
}

export const RESTED: Hold = { held: 0, recovering: 0 };

/** The beat an effect arrives, for an action accepted on `beat`. */
export function arrivalBeat(route: RouteName, beat: number): number {
  return beat + tideFamily.routes[route].delayBeats;
}

/** Advances the hold-and-recover rhythm shared by the beam and the reef's pump by one beat. */
export function advanceHold(route: HeldRoute, hold: Hold, used: boolean): Hold {
  const { maxHoldBeats, recoveryBeats } = tideFamily.routes[route];
  if (used) {
    const held = hold.held + 1;
    return held >= maxHoldBeats ? { held: 0, recovering: recoveryBeats } : { held, recovering: 0 };
  }
  // Letting go early restarts the count.
  return { held: 0, recovering: Math.max(0, hold.recovering - 1) };
}
