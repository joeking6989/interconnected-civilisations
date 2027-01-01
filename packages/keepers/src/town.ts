import { balance, needs, type Ledger, type Town, type TownAction } from '@holobiont/simulation';

/** Enough fish to start taking them again. */
const PLENTY = 20;

/** Brings the lines in while the water is thin and sends them back out once it has filled, as the town's page suggests. */
export function tendTown({ town, ledger }: { town: Town; ledger: Ledger }): TownAction[] {
  const thin = needs(town, ledger).some(({ kind }) => kind === 'quiet-water');
  const gardeners = town.hands.filter(({ job }) => job === 'garden');
  const fishers = town.hands.filter(({ job }) => job === 'line');
  const send = (hands: Town['hands'], job: 'line' | 'garden') =>
    hands.map(({ name }) => ({ kind: 'assign' as const, hand: name, job }));
  if (thin) return send(fishers, 'garden');
  return balance(ledger, 'fish', 'grounds') >= PLENTY ? send(gardeners.slice(1), 'line') : [];
}
