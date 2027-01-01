import { describe, expect, it } from 'vitest';
import { tideFamily } from '@holobiont/rules';
import { advanceHold, arrivalBeat, createCoast, naturalRain, RESTED, stepCoast } from '@holobiont/simulation';

describe('the beat law', () => {
  it('matches the blueprint timing example', () => {
    expect([0, 1, 4].map((beat) => arrivalBeat('surface-light', beat))).toEqual([4, 5, 8]);
    expect([10, 11, 14].map((beat) => arrivalBeat('reef-rain', beat))).toEqual([16, 17, 20]);
  });

  it('gives the same example when real beams are sent into the western channel', () => {
    let state = createCoast('timing');
    const due: number[] = [];
    for (let beat = 0; beat < 12; beat++) {
      const send = [0, 1, 4].includes(beat);
      const step = stepCoast(
        state,
        send ? [{ id: `b${beat}`, kind: 'beam', mode: 'narrow', aim: tideFamily.coast.beds.west }] : [],
      );
      due.push(
        ...step.outbound.flatMap(({ route }) =>
          route === 'surface-light' ? [arrivalBeat(route, beat)] : [],
        ),
      );
      state = step.state;
    }
    expect(due).toEqual([4, 5, 8]);
  });

  it('allows four beats, then makes the source recover for two', () => {
    let hold = RESTED;
    const usable: boolean[] = [];
    for (let beat = 0; beat < 12; beat++) {
      const canUse = hold.recovering === 0;
      usable.push(canUse);
      hold = advanceHold('surface-light', hold, canUse);
    }
    expect(usable.map(Number).join('')).toBe('111100111100');
  });
});

describe('natural weather', () => {
  it('replays from its seed and differs between seeds', () => {
    expect(naturalRain('a', 3)).toEqual(naturalRain('a', 3));
    expect(naturalRain('a', 3)).not.toEqual(naturalRain('b', 3));
  });

  it('is the same whatever the keeper does', () => {
    const weather = (busy: boolean) => {
      let state = createCoast('storm');
      return Array.from({ length: 300 }, (_, beat) => {
        const aim = { x: (beat * 37) % 500, y: 600 };
        ({ state } = stepCoast(state, busy ? [{ id: `${beat}`, kind: 'beam', mode: 'narrow', aim }] : []));
        return [state.raining, state.wind];
      });
    };
    expect(weather(true)).toEqual(weather(false));
  });
});
