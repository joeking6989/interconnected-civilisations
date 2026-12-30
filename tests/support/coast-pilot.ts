import { tideFamily, type Point } from '@holobiont/rules';
import {
  balance,
  BOATS,
  createCoast,
  inPlay,
  nextLight,
  shoals,
  stepCoast,
  type CoastAction,
  type CoastState,
  type CoastStep,
} from '@holobiont/simulation';

const law = tideFamily.coast;

export interface Plan {
  /** Send the scout and spend lamp power on the wreck whenever no boat needs it. */
  readonly scout?: boolean;
  /** Wash the salt off before anything else. */
  readonly washFirst?: boolean;
  /** Leave the ferry to find its own way. */
  readonly skipFerry?: boolean;
  /** Never touch the lamp. */
  readonly dark?: boolean;
  /** Use one beam setting only. */
  readonly only?: 'narrow' | 'broad';
}

/** Plays the coast using only what a keeper can see on screen: boat, rocks, lamp, heat, cistern. */
export function decide(state: CoastState, plan: Plan = {}): CoastAction[] {
  const actions: CoastAction[] = [];
  const water = balance(state.ledger, 'water', 'cistern');
  const thirsty =
    inPlay(state, 'farm') &&
    balance(state.ledger, 'water', 'terraces') < law.terraceWater &&
    !state.asleep.terraces;
  const crusted = plan.washFirst || state.lens.salt === law.lens.saltMax;
  if (crusted && state.lens.salt > 0 && water >= law.lens.clearSaltWater) {
    actions.push({ kind: 'wash-lens' });
  } else if (thirsty && water >= law.terraceWater) {
    actions.push({ kind: 'water-terraces' });
  }
  const sleeping = (['quay', 'lofts', 'terraces'] as const).find((name) => state.asleep[name]);
  if (sleeping && balance(state.ledger, 'timber', 'yard') > 0) {
    actions.push({ kind: 'repair', district: sleeping });
  }
  if (plan.dark) return actions;

  const { scout } = state;
  const boat = BOATS.map((name) => state.boats[name]).find(
    ({ status }, i) => (status === 'underway' || status === 'grounded') && !(plan.skipFerry && i === 1),
  );
  if (boat) {
    let aim: Point = boat;
    if (boat.status === 'underway') {
      aim = nextLight(boat, shoals(state));
    }
    const inBroad = Math.hypot(aim.x, aim.y) < law.lens.broad.reach;
    const mode = plan.only ?? (inBroad ? 'broad' : 'narrow');
    actions.push({ kind: 'beam', aim: { x: Math.round(aim.x), y: Math.round(aim.y) }, mode });
  } else if (plan.scout && inPlay(state, 'scout')) {
    if (scout.status === 'home') actions.push({ kind: 'send-scout' });
    if (scout.status !== 'done') {
      actions.push({ kind: 'beam', aim: { x: law.wreck.x, y: law.wreck.y }, mode: 'narrow' });
    }
  }
  return actions;
}

/** Plays whole tides and returns every step. */
export function play(seed: string, tides: number, plan: Plan = {}): CoastStep[] {
  const steps: CoastStep[] = [];
  let state = createCoast(seed);
  for (let beat = 0; beat < tides * tideFamily.beatsPerTide; beat++) {
    const step = stepCoast(
      state,
      decide(state, plan).map((action, i) => ({ ...action, id: `${beat}-${i}` })),
    );
    steps.push(step);
    state = step.state;
  }
  return steps;
}

/** Plays the lessons through and stops once every mechanic is in play. */
export function playLessons(seed: string, plan: Plan = {}, limit = 4000): CoastStep[] {
  const steps: CoastStep[] = [];
  let state = createCoast(seed, { lessons: true });
  for (let beat = 0; beat < limit && state.lesson !== null; beat++) {
    const step = stepCoast(
      state,
      decide(state, plan).map((action, i) => ({ ...action, id: `${beat}-${i}` })),
    );
    steps.push(step);
    state = step.state;
  }
  return steps;
}
