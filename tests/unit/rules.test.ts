import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TIDE_FAMILY_HASH, tideFamily, tideFamilySchema } from '@holobiont/rules';

const bytes = readFileSync('rules/tide-family-v1.json');

/** A copy of the rules with one value changed, addressed as "coast.lamp.start". */
function withValue(path: string, value: unknown): unknown {
  const copy = JSON.parse(bytes.toString());
  const keys = path.split('.');
  const last = keys.pop() as string;
  const parent = keys.reduce((node, key) => node[key], copy);
  // JSON.stringify drops undefined, which is how a key is removed.
  parent[last] = value;
  return JSON.parse(JSON.stringify(copy));
}

describe('tide family v1', () => {
  it('matches its committed hash', () => {
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(TIDE_FAMILY_HASH);
  });

  it.each([
    ['a missing unit', 'units.water', undefined],
    ['an unknown unit', 'units.mana', 'Magic.'],
    ['light sent as water', 'routes.surface-light.unit', 'water'],
    ['a route that is not allowed', 'routes.surface-chat', { unit: 'light' }],
    ['a zero delay', 'routes.reef-rain.delayBeats', 0],
    ['a negative delay', 'routes.surface-light.delayBeats', -4],
    ['a fractional delay', 'routes.surface-light.delayBeats', 1.5],
    ['an endless hold', 'routes.surface-light.maxHoldBeats', 9000],
    ['a negative capacity', 'coast.lamp.capacity', -1],
    ['a lamp over capacity', 'coast.lamp.start', 9999],
    ['storm water from nowhere', 'bank.stormWaterUnits', 9],
    ['a lens that never relights', 'coast.lens.relightAt', 60],
    ['no way to survive alone', 'coast.cistern.handPumpEveryBeats', 200],
    ['a spring that could never refill', 'reef.spring.clogLoss', 90],
    ['a bed with no light to give', 'reef.lightFallsWithinBeats', 20],
    ['coral over a home', 'tides.first.corals', [{ x: -330, y: 700, r: 60 }]],
    ['a reef mechanic nobody teaches', 'reef.lessons', [{ name: 'bubble', uses: [] }]],
    ['a blocked harbour', 'tides.first.shoals', [{ x: 0, y: 200, r: 90 }]],
  ])('refuses %s', (_name, path, value) => {
    expect(tideFamilySchema.safeParse(withValue(path, value)).success).toBe(false);
  });

  it('keeps the blueprint silt example exact in ledger units', () => {
    const { reef, bank } = tideFamily;
    const spare = (cut: number, trapped: number, extraLight: number, stored = 0) => {
      const silt = Math.min(cut * bank.soilUnitsPerBarePlot, bank.estuaryUnits) - trapped;
      const usable = Math.max(0, reef.naturalLightUnitsPerBed + extraLight - silt * reef.lightBlockedPerSoil);
      return usable * reef.oxygenPerLight - reef.townOxygenUnits + stored;
    };
    const need = reef.diveOxygenUnits;
    expect(spare(0, 0, 0)).toBe(need);
    expect(spare(2, 0, 0)).toBe(0);
    expect(spare(2, 1, 0)).toBe(need - 1);
    expect(spare(2, 1, 1)).toBe(need);
    expect(spare(2, 1, 0, reef.reserveOxygenUnits)).toBe(need);
  });

  it('makes one extra unit of light cost more than a single hold', () => {
    expect(tideFamily.grainsPerUnit).toBeGreaterThan(tideFamily.routes['surface-light'].maxHoldBeats);
  });
});
