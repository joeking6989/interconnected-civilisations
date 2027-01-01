/** What a world wants shown over it, in plain values. The HUD draws this and knows nothing about lamps or bubbles. */
export interface Readout {
  readonly title: string;
  readonly untimed: boolean;
  /** Beats in a night, for a world whose nights are not the usual length. */
  readonly beats?: number;
  readonly goals: readonly Goal[];
  readonly gauges: readonly Gauge[];
  readonly actions: readonly Action[];
  readonly tags: readonly Tag[];
}

export interface Goal {
  readonly text: string;
  readonly done: boolean;
  readonly optional?: boolean;
}

export interface Gauge {
  readonly label: string;
  readonly look: 'store' | 'heat' | 'water' | 'air';
  readonly amount: number;
  readonly limit: number;
  /** A line across the bar where something changes. */
  readonly mark?: number;
  readonly alarm?: boolean;
}

export interface Action {
  readonly key: string;
  readonly title: string;
  readonly note: string;
  readonly ready: boolean;
  /** Pulses while a lesson is waiting for it. */
  readonly nudge?: boolean;
  readonly press: () => void;
}

/** A small label that follows something in the world. */
export interface Tag {
  readonly key: string;
  readonly text: string;
  readonly at: { readonly x: number; readonly y: number };
}

/** The clock and heading every world shows the same way. */
export const heading = (
  {
    lesson,
    nights,
    season,
  }: { readonly lesson: number | null; readonly nights: number; readonly season: number },
  lessons: number,
) => {
  if (lesson !== null) return `Lesson ${lesson + 1} of ${lessons}`;
  return season === 1 ? `Night ${nights + 1}` : `Season ${season}, night ${nights + 1}`;
};
