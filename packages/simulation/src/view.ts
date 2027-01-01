import type { CoastState } from './coast';
import type { Ledger } from './ledger';
import type { ReefState } from './reef';
import type { SkyState } from './sky';

/**
 * What a keeper's own instruments can show. The seed would give away weather that has not happened yet, and the
 * outside accounts would give away where things came from, so neither ever leaves the server.
 */
type Hidden = 'seed' | 'waters' | 'outcomes' | 'ruleHash';
export type CoastView = Omit<CoastState, Hidden>;
export type ReefView = Omit<ReefState, Hidden>;
export type SkyView = Omit<SkyState, Hidden>;

function localBooks(ledger: Ledger): Ledger {
  return Object.fromEntries(
    Object.entries(ledger).map(([unit, accounts]) => [
      unit,
      Object.fromEntries(Object.entries(accounts).filter(([name]) => !name.startsWith('~'))),
    ]),
  ) as Ledger;
}

function view<State extends CoastState | ReefState | SkyState>(state: State): Omit<State, Hidden> {
  const { seed: _seed, waters: _waters, outcomes: _outcomes, ruleHash: _hash, ...rest } = state;
  return { ...rest, ledger: localBooks(state.ledger) };
}

export const viewCoast = (state: CoastState): CoastView => view(state);
export const viewReef = (state: ReefState): ReefView => view(state);
export const viewSky = (state: SkyState): SkyView => view(state);
