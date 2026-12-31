export interface Outcome<Reason extends string = string> {
  readonly id: string;
  readonly beat: number;
  readonly accepted: boolean;
  readonly reason?: Reason | 'malformed';
}

/** What every world keeps so that a repeated intent gets its first answer and is never charged twice. */
interface Remembers<Reason extends string> {
  beat: number;
  outcomes: Record<string, Outcome<Reason>>;
}

/**
 * Settles this beat's intents in order. `judge` applies an intent and returns null, or returns why it was refused
 * and changes nothing.
 */
export function settleIntents<Intent extends { readonly id: string }, Reason extends string>(
  state: Remembers<Reason>,
  intents: readonly Intent[],
  isWellFormed: (intent: Intent) => boolean,
  judge: (intent: Intent) => Reason | null,
): Outcome<Reason>[] {
  return intents.map((intent) => {
    const earlier = Object.hasOwn(state.outcomes, intent.id) ? state.outcomes[intent.id] : undefined;
    if (earlier) return earlier;
    const reason: Reason | 'malformed' | null = isWellFormed(intent) ? judge(intent) : 'malformed';
    const outcome: Outcome<Reason> = {
      id: intent.id,
      beat: state.beat,
      accepted: !reason,
      ...(reason && { reason }),
    };
    state.outcomes[intent.id] = outcome;
    return outcome;
  });
}

/** Drops answers from before the tide that just ended. Those intents can no longer be retried. */
export function forgetOldOutcomes<Reason extends string>(
  state: Remembers<Reason>,
  beatsPerTide: number,
): void {
  state.outcomes = Object.fromEntries(
    Object.entries(state.outcomes).filter(([, { beat }]) => beat >= state.beat - beatsPerTide),
  );
}

export const isId = (id: unknown): id is string => typeof id === 'string' && id.length > 0 && id.length <= 64;

export const isPlace = (point: { x: number; y: number } | undefined): boolean =>
  [point?.x, point?.y].every((n) => Number.isInteger(n) && Math.abs(n as number) <= 2000);
