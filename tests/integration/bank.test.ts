import { describe, expect, it } from 'vitest';
import { tideFamily } from '@holobiont/rules';
import {
  audit,
  balance,
  createCoast,
  createLink,
  createReef,
  stepCoast,
  stepLink,
  stepReef,
  type CoastAction,
  type CoastState,
  type LinkState,
  type LinkStep,
  type ReefAction,
} from '@holobiont/simulation';
import { play } from '../support/coast-pilot';
import { playReef } from '../support/reef-pilot';

const { bank, beatsPerTide, grainsPerUnit: UNIT, reef: law, routes } = tideFamily;
const SEEDS = Array.from({ length: 12 }, (_, i) => `bank-${i}`);
const slow = { timeout: 60_000 };

type Orders = Readonly<Record<number, { coast?: readonly CoastAction[]; reef?: readonly ReefAction[] }>>;

/** Plays a linked pair where nobody touches anything except what the orders say. */
function run(seed: string, orders: Orders = {}, beats = beatsPerTide - 1) {
  let state: LinkState = createLink(seed);
  const steps: LinkStep[] = [];
  for (let beat = 0; beat < beats; beat++) {
    const id = <T>(action: T, i: number) => ({ ...action, id: `${beat}-${i}` });
    const step = stepLink(state, {
      coast: (orders[beat]?.coast ?? []).map(id),
      reef: (orders[beat]?.reef ?? []).map(id),
    });
    steps.push(step);
    ({ state } = step);
    expect([...audit(state.coast.ledger), ...audit(state.reef.ledger)]).toEqual([]);
  }
  return { state, steps };
}

const FELL_TWO: Orders = { 0: { coast: [{ kind: 'fell-willow' }, { kind: 'fell-willow' }] } };
const TRAP = { kind: 'set-trap', bed: bank.mouth } as const;
/** One unit of lamp light, as two full holds on the river's bed with a rest between. */
const EXTRA_UNIT: Orders = Object.fromEntries(
  [0, 1, 2, 3, 6, 7, 8, 9].map((beat) => [
    beat + 120,
    { coast: [{ kind: 'beam', mode: 'narrow', aim: at(tideFamily.coast.beds[bank.mouth]) }] },
  ]),
);
function at({ x, y }: { x: number; y: number }) {
  return { x, y };
}

/** Whole units of usable light the river's bed had, and what is left for a dive once the town has breathed. */
function outcome({ state }: { state: LinkState }) {
  const { landed, blocked } = state.reef.lit[bank.mouth];
  const usable = (landed - blocked) / UNIT;
  return { landed: landed / UNIT, blocked: blocked / UNIT, spare: usable - law.townOxygenUnits };
}

describe('one storm, two choices', () => {
  it('splits the storm the way the blueprint says, whatever is left of the bank', () => {
    for (const orders of [{}, FELL_TWO]) {
      const { ledger } = run('storm', orders).state.coast;
      expect(balance(ledger, 'water', '~estuary')).toBe(bank.estuaryUnits * UNIT);
      expect(balance(ledger, 'water', '~air')).toBe(bank.airUnits * UNIT);
      expect(balance(ledger, 'water', '~roots')).toBe(bank.capturedUnits * UNIT);
    }
  });

  it('keeps the water clear and lets the dive go ahead while the willows stand', () => {
    const pier: Orders = { 0: { coast: [{ kind: 'salvage-pier' }] } };
    const { state, steps } = run('intact', pier);
    expect(steps.flatMap(({ sent }) => sent)).toEqual([]);
    expect(state.coast.pier).toBe(false);
    expect(outcome({ state })).toEqual({ landed: 4, blocked: 0, spare: law.diveOxygenUnits });
  });

  it('takes two units of light from the reef when two willows are felled', () => {
    const { state, steps } = run('felled', FELL_TWO);
    const silt = steps.flatMap(({ sent }) => sent).filter(({ route }) => route === 'river-silt');
    expect(silt.length).toBe(2 * UNIT);
    expect(balance(state.coast.ledger, 'soil', '~estuary')).toBe(2 * UNIT);
    expect(-balance(state.reef.ledger, 'soil', '~river')).toBe(
      2 * UNIT + tideFamily.tides.first.reefSiltUnits.east * UNIT,
    );
    expect(outcome({ state })).toEqual({ landed: 4, blocked: 2, spare: 0 });
  });

  it('leaves the dive one unit short with a trap, and saves it with one more unit of light', () => {
    const trapped: Orders = { 0: { ...FELL_TWO[0], reef: [TRAP] } };
    const short = run('trap', trapped);
    expect(balance(short.state.reef.ledger, 'soil', 'trap')).toBe(UNIT);
    expect(outcome(short)).toEqual({ landed: 4, blocked: 1, spare: law.diveOxygenUnits - 1 });

    const helped = run('trap', { ...trapped, ...EXTRA_UNIT });
    expect(outcome(helped)).toEqual({ landed: 5, blocked: 1, spare: law.diveOxygenUnits });
    const lamp = ({ state }: { state: LinkState }) => balance(state.coast.ledger, 'light', 'lamp');
    expect(lamp(short) - lamp(helped)).toBe(UNIT);
    // The other way out is the stored reserve, which is exactly the missing unit.
    expect(outcome(short).spare + law.reserveOxygenUnits).toBe(law.diveOxygenUnits);
  });

  it('lands each grain of soil on the beat it is due, and nothing without the river', () => {
    const { steps } = run('river', FELL_TWO);
    const sent = steps.flatMap(({ sent: list }) => list).map(({ sent: beat }) => beat);
    const landed = steps.flatMap(({ settled }, beat) => settled.map(() => beat));
    expect(landed).toEqual(sent.map((beat) => beat + routes['river-silt'].delayBeats));
    const alone = createReef('river/reef', { waters: 'river' });
    let state = alone;
    for (let beat = 0; beat < beatsPerTide - 1; beat++) ({ state } = stepReef(state, []));
    expect(state.lit[bank.mouth].blocked).toBe(0);
  });

  it('counts trapped soil once: caught, then given to the gardens', () => {
    const { state } = run('once', {
      0: { ...FELL_TWO[0], reef: [TRAP] },
      200: { reef: [{ kind: 'empty-trap' }] },
      201: { reef: [{ kind: 'empty-trap' }] },
    });
    expect(balance(state.reef.ledger, 'soil', 'trap')).toBe(0);
    expect(balance(state.reef.ledger, 'soil', 'compost')).toBe(UNIT);
  });
});

describe('the way back', () => {
  const bare = (seed: string): CoastState => {
    const orders = [{ kind: 'fell-willow' as const, id: 'a' }];
    return stepCoast(createCoast(seed), orders).state;
  };
  const wait = (state: CoastState, beats: number, rain = 0) => {
    for (let i = 0; i < beats; i++) ({ state } = stepCoast(state, [], { west: rain, east: 0 }));
    return state;
  };

  it('grows reeds for a barrel of water, and they hold from the next tide', () => {
    let state = wait(bare('reeds'), 10);
    const before = balance(state.ledger, 'water', 'cistern');
    ({ state } = stepCoast(state, [{ kind: 'plant-reeds', id: 'b' }]));
    expect(before - balance(state.ledger, 'water', 'cistern')).toBe(tideFamily.coast.reedWater);
    expect(state.bank.plots).toEqual(['rooted', 'rooted', 'rooted', 'growing']);
    expect(wait(state, beatsPerTide).bank.plots).toEqual(['rooted', 'rooted', 'rooted', 'rooted']);
  });

  it('grows them for nothing where enough rain falls, once the farm has had its fill', () => {
    const { terraceWater, reedWater } = tideFamily.coast;
    expect(wait(bare('rain'), terraceWater + reedWater - 2, 1).bank.plots).toContain('bare');
    expect(wait(bare('rain'), terraceWater + reedWater, 1).bank.plots).toContain('growing');
    expect(wait(bare('rain'), terraceWater + reedWater).bank.plots).toContain('bare');
  });

  it(
    'is fed by the reef: warm water pumped up a vent regrows the bank, unless the intake is choked',
    slow,
    () => {
      const { x, y } = law.chimneys.west;
      const pump = { kind: 'current', from: { x, y: y - 200 }, to: { x, y } } as const;
      const pumping: Orders = Object.fromEntries(
        Array.from({ length: 60 }, (_, beat) => [beat, { reef: [pump] }]),
      );
      const cut: Orders = { ...pumping, 0: { coast: [{ kind: 'fell-willow' }], reef: [pump] } };
      expect(run('cycle', cut, 120).state.coast.bank.plots).toContain('growing');
      expect(run('cycle', { 0: { coast: [{ kind: 'fell-willow' }] } }, 120).state.coast.bank.plots).toContain(
        'bare',
      );

      const choked = createReef('choked');
      choked.clog = law.spring.clogMax;
      const step = stepReef(choked, [{ ...pump, id: 'p' }]);
      expect(step.outcomes[0]?.accepted).toBe(true);
      expect(step.outbound).toEqual([]);
      expect(step.events.map(({ kind }) => kind)).toContain('vents-choked');
    },
  );

  it(
    'never needs the pier or a willow: three ways to mend the ferry, and a town that lives without her',
    slow,
    () => {
      for (const seed of SEEDS) {
        for (const wood of ['pier', 'willows', 'none'] as const) {
          const last = play(seed, 3, { wood }).at(-1)?.state as CoastState;
          expect(last.lastTide?.passed, `${seed} ${wood}`).toBe(true);
          expect(last.pier).toBe(wood !== 'pier');
          expect(last.bank.plots.includes('bare')).toBe(wood === 'willows');
        }
      }
    },
  );
});

describe('the silt trap', () => {
  it('leaves more warmth or more light than it costs on a silted tide', slow, () => {
    const passed = (trap: boolean) =>
      SEEDS.filter((seed) => playReef(seed, 3, { trap }).at(-1)?.state.lastTide?.passed).length;
    expect(passed(true)).toBeGreaterThanOrEqual(passed(false));
  });
});
