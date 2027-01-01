import { describe, expect, it } from 'vitest';
import { tideFamily } from '@holobiont/rules';
import {
  acceptTown,
  audit,
  balance,
  createCoast,
  createLink,
  createReef,
  move,
  passNight,
  stepCoast,
  stepLink,
  stepReef,
  toolReady,
  type CoastState,
  type Ledger,
  type LinkState,
  type Tool,
  type Town,
} from '@holobiont/simulation';
import { decide } from '../support/coast-pilot';
import { decideReef } from '../support/reef-pilot';
import { tendTown } from '../support/town-pilot';

const { beatsPerTide, coast: law, reef, town: rules } = tideFamily;

/** Gives a town its finished tool by paying for it and doing the work, as a keeper would. */
function build({ town, ledger }: { town: Town; ledger: Ledger }, tool: Tool): void {
  move(ledger, 'timber', '~forest', 'yard', rules.tool.timber);
  expect(acceptTown(town, ledger, { kind: 'start-tool' }, tool)).toBeNull();
  const [maker] = town.hands;
  if (maker) maker.job = 'craft';
  for (let night = 1; night <= rules.tool.nights; night++)
    passNight(town, ledger, { seed: 'tool', night, tide: 'first', garden: () => 3, habitat: 2 });
  expect(toolReady(town)).toBe(true);
}

describe('the lighthouse winch', () => {
  /** Beats of light it takes to free a skiff from a rock, and the oil that left the lamp. */
  function free(withWinch: boolean) {
    let state: CoastState = createCoast('winch');
    if (withWinch) build(state, 'winch');
    state.boats.skiff.status = 'grounded';
    const before = balance(state.ledger, 'light', 'lamp');
    const { x, y } = state.boats.skiff;
    for (let beat = 1; beat < 60; beat++) {
      const id = String(beat);
      ({ state } = stepCoast(state, [{ kind: 'beam', mode: 'narrow', aim: { x, y }, id }]));
      if (state.boats.skiff.status !== 'grounded')
        return { beat, state, oil: before - balance(state.ledger, 'light', 'lamp') };
    }
    throw new Error('she never came free');
  }

  it('frees a boat sooner and is paid for in oil', () => {
    const [bare, winched] = [free(false), free(true)];
    expect(winched.beat).toBeLessThan(bare.beat);
    expect(balance(winched.state.ledger, 'light', '~winch')).toBe(rules.tool.winchLight);
    expect(winched.state.town.tool?.uses).toBe(rules.tool.uses - 1);
    expect(balance(bare.state.ledger, 'light', '~winch')).toBe(0);
  });
});

describe('the reef’s intake screen', () => {
  const night = (withScreen: boolean) => {
    let state = createReef('screen');
    if (withScreen) build(state, 'screen');
    for (let beat = 0; beat < beatsPerTide; beat++) ({ state } = stepReef(state, [], { west: 1, east: 1 }));
    return state;
  };

  it('keeps the intake clear and is paid for in warmth', () => {
    const [bare, screened] = [night(false), night(true)];
    expect(screened.clog).toBe(bare.clog - 1);
    expect(balance(screened.ledger, 'heat', '~water')).toBe(rules.tool.screenHeat);
    expect(screened.town.tool?.uses).toBe(rules.tool.uses - 1);
  });
});

describe('what the keepers do to the fish', () => {
  const grounds = ({ ledger }: { ledger: Ledger }) => balance(ledger, 'fish', 'grounds');

  it('leaves fewer fish at the lighthouse when the bank above them is bare', () => {
    const play = (fell: boolean) => {
      let state = createCoast('fish');
      for (let beat = 0; beat < beatsPerTide * 3; beat++) {
        const order = [{ kind: 'fell-willow' as const, id: `${beat}` }];
        ({ state } = stepCoast(state, fell && beat < 4 ? order : []));
      }
      return state;
    };
    expect(grounds(play(true))).toBeLessThan(grounds(play(false)));
  });

  it('leaves fewer fish at the reef when its kelp stands in the dark', () => {
    const play = (light: number) => {
      let state = createReef('fish');
      for (let beat = 0; beat < beatsPerTide * 3; beat++)
        ({ state } = stepReef(state, [], { west: light, east: light }));
      return state;
    };
    expect(grounds(play(0))).toBeLessThan(grounds(play(2)));
  });
});

describe('two neglected worlds', () => {
  const night = (state: LinkState, tended: boolean): LinkState => {
    for (let beat = 0; beat < beatsPerTide; beat++) {
      const id = <T>(action: T, i: number) => ({ ...action, id: `${state.coast.beat}-${i}` });
      const coast = tended
        ? [...decide(state.coast, { reeds: true, scout: true }), ...tendTown(state.coast)].map(id)
        : [];
      const below = tended
        ? [...decideReef(state.reef, { dive: true, rescue: true }), ...tendTown(state.reef)].map(id)
        : [];
      ({ state } = stepLink(state, { coast, reef: below }));
      expect([...audit(state.coast.ledger), ...audit(state.reef.ledger)]).toEqual([]);
    }
    return state;
  };
  const dark = ({ coast, reef: below }: LinkState) =>
    [...Object.values(coast.asleep), ...Object.values(below.asleep)].filter(Boolean).length;

  /** Every window lit, roots on the whole bank, warm water, and fish in both seas. */
  const whole = (state: LinkState) =>
    dark(state) === 0 &&
    !state.coast.bank.plots.includes('bare') &&
    state.reef.clog < tideFamily.reef.spring.clogMax &&
    [state.coast, state.reef].every(({ ledger }) => balance(ledger, 'fish', 'grounds') > rules.fish.thin);

  it('stop getting worse, and come all the way back once somebody tends them', { timeout: 120_000 }, () => {
    for (const seed of ['ruin-a', 'ruin-b', 'ruin-c']) {
      let state = createLink(seed);
      state.coast.bank.plots = state.coast.bank.plots.map(() => 'bare');
      for (let i = 0; i < 12; i++) state = night(state, false);
      expect(dark(state)).toBeGreaterThan(2);
      const bottom = state.reef.clog;
      state = night(state, false);
      expect(state.reef.clog).toBe(bottom);
      const after: LinkState[] = [];
      for (let i = 0; i < 12; i++) after.push((state = night(state, true)));
      expect(after.some(whole), seed).toBe(true);
    }
  });
});

describe('a weary town', () => {
  it('has less to give its keeper the next night, and never an impossible amount', () => {
    let state = createCoast('weary');
    move(state.ledger, 'food', 'larder', '~spoiled', balance(state.ledger, 'food', 'larder'));
    for (const hand of state.town.hands) hand.job = 'rest';
    move(state.ledger, 'light', 'lamp', '~fog', balance(state.ledger, 'light', 'lamp'));
    for (let beat = 0; beat < beatsPerTide; beat++) ({ state } = stepCoast(state, []));
    expect(state.town.hands.every(({ weary }) => weary)).toBe(true);
    const lost = state.town.hands.length * rules.wearyLight;
    expect(balance(state.ledger, 'light', 'lamp')).toBe(law.lamp.rechargePerTide - lost);
    expect(audit(state.ledger)).toEqual([]);
    expect(reef.spring.rechargePerTide).toBeGreaterThan(
      rules.handsMost * rules.wearyHeat + reef.spring.clogLoss * reef.spring.clogMax,
    );
  });
});
