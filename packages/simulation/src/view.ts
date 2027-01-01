import type { CoastState } from './coast';
import type { Ledger } from './ledger';
import type { ReefState } from './reef';

/**
 * What a keeper's own instruments can show. The seed would give away weather that has not happened yet, and the
 * outside accounts would give away where things came from, so neither ever leaves the server.
 */
type Hidden = 'seed' | 'waters' | 'outcomes' | 'ruleHash';
export type CoastView = Omit<CoastState, Hidden>;
export type ReefView = Omit<ReefState, Hidden>;

function localBooks(ledger: Ledger): Ledger {
  return Object.fromEntries(
    Object.entries(ledger).map(([unit, accounts]) => [
      unit,
      Object.fromEntries(Object.entries(accounts).filter(([name]) => !name.startsWith('~'))),
    ]),
  ) as Ledger;
}

export function viewCoast({
  seed: _seed,
  waters: _waters,
  outcomes: _outcomes,
  ruleHash: _hash,
  ...rest
}: CoastState): CoastView {
  return { ...rest, ledger: localBooks(rest.ledger) };
}

export function viewReef({
  seed: _seed,
  waters: _waters,
  outcomes: _outcomes,
  ruleHash: _hash,
  ...rest
}: ReefState): ReefView {
  return { ...rest, ledger: localBooks(rest.ledger) };
}
