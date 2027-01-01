import { tideFamily, type HomeName, type Point } from '@holobiont/rules';
import {
  balance,
  BEDS,
  capacityOf,
  corals,
  createReef,
  DIVE_AIR,
  DWELLINGS,
  HOME_AIR,
  isOpen,
  nextLight,
  reefInPlay,
  stepReef,
  TRAP_HOLDS,
  type ReefAction,
  type ReefState,
  type ReefStep,
} from '@holobiont/simulation';

const law = tideFamily.reef;

export interface ReefPlan {
  /** Never open a sluice. */
  readonly still?: boolean;
  /** Short drags only, to save warmth. */
  readonly gentle?: boolean;
  /** Fill the diver's tank once the homes are safe. */
  readonly dive?: boolean;
  /** When the intake is choked, let the homes wait and fill the diver's tank before anything else. */
  readonly rescue?: boolean;
  /** Spend the reserve as soon as a home needs it. */
  readonly bypass?: boolean;
  /** Clear silt before moving any air. */
  readonly flushFirst?: boolean;
  /** Hang the trap over the bed the river runs across, and empty it when it fills. */
  readonly trap?: boolean;
}

/** A drag that starts just behind something and points where it should go. */
export function dragBehind(place: Point, towards: Point, gentle: boolean): ReefAction {
  const [dx, dy] = [towards.x - place.x, towards.y - place.y];
  const gap = Math.max(1, Math.hypot(dx, dy));
  const at = (length: number) => ({
    x: Math.round(place.x + (dx / gap) * length),
    y: Math.round(place.y + (dy / gap) * length),
  });
  return { kind: 'current', from: at(-40), to: at(gentle ? 120 : 200) };
}

/** Plays the reef using only what a keeper can see on screen. */
export function decideReef(state: ReefState, plan: ReefPlan = {}): ReefAction[] {
  if (plan.still) return [];
  const actions: ReefAction[] = [];
  const air = (home: HomeName) => balance(state.ledger, 'oxygen', home);
  if (plan.bypass && balance(state.ledger, 'oxygen', 'reserve') >= HOME_AIR) {
    const home = DWELLINGS.find((name) => isOpen(state, name) && air(name) === 0);
    if (home) actions.push({ kind: 'open-reserve', home });
  }
  const mayDive =
    reefInPlay(state, 'dive') && (state.lesson !== null ? state.clog > 0 : !!plan.dive && state.clog >= 2);
  if (mayDive && air('workshop') >= DIVE_AIR && state.diver.status !== 'working') {
    actions.push({ kind: 'send-diver' });
  }

  if (reefInPlay(state, 'trap') && (plan.trap || state.lesson !== null)) {
    const held = balance(state.ledger, 'soil', 'trap');
    if (state.trap === null) actions.push({ kind: 'set-trap', bed: tideFamily.bank.mouth });
    else if (state.lesson === null && held >= TRAP_HOLDS) actions.push({ kind: 'empty-trap' });
  }

  const tank: HomeName[] = mayDive ? ['workshop'] : [];
  const choked = plan.rescue && state.clog === law.spring.clogMax;
  const wants: HomeName[] = choked ? [...tank, ...DWELLINGS] : [...DWELLINGS, ...tank];
  const open = wants.filter((name) => isOpen(state, name) && air(name) < capacityOf(name));
  const buried = BEDS.filter((bed) => balance(state.ledger, 'soil', `silt-${bed}`) > 0);
  const flush = () => {
    const bed = buried.at(0);
    if (!bed) return false;
    const { x, y } = law.beds[bed];
    actions.push({ kind: 'current', from: { x, y: y - 90 }, to: { x, y: y + 60 } });
    return true;
  };
  if (plan.flushFirst && flush()) return actions;
  if (state.diver.status === 'working') return actions;

  const homewards = state.bubbles
    .filter((bubble) => bubble.y > 0)
    .flatMap((bubble) => open.slice(0, 1).map((name) => ({ bubble, home: law.homes[name] })))
    .sort((a, b) => b.bubble.y - a.bubble.y)[0];
  if (homewards) {
    const { bubble, home } = homewards;
    const target = nextLight(bubble, corals(state), 240, home);
    actions.push(
      dragBehind(
        bubble,
        Math.hypot(home.x - bubble.x, home.y - bubble.y) < 200 ? home : target,
        !!plan.gentle,
      ),
    );
  } else if (open.length > 0) {
    flush();
  }
  return actions;
}

function playUntil(
  state: ReefState,
  plan: ReefPlan,
  stop: (state: ReefState, beat: number) => boolean,
): ReefStep[] {
  const steps: ReefStep[] = [];
  for (let beat = 0; !stop(state, beat); beat++) {
    const step = stepReef(
      state,
      decideReef(state, plan).map((action, i) => ({ ...action, id: `${beat}-${i}` })),
    );
    steps.push(step);
    state = step.state;
  }
  return steps;
}

export const playReef = (seed: string, tides: number, plan: ReefPlan = {}, waters = seed) =>
  playUntil(createReef(seed, { waters }), plan, (_state, beat) => beat >= tides * tideFamily.beatsPerTide);

export const playReefLessons = (seed: string, plan: ReefPlan = {}, limit = 4000) =>
  playUntil(
    createReef(seed, { lessons: true }),
    plan,
    (state, beat) => state.lesson === null || beat >= limit,
  );
