import type { UnitName } from '@holobiont/rules';

export type Ledger = Record<UnitName, Record<string, number>>;

/**
 * Accounts starting with "~" stand for the world outside the settlement: sun, sky, sea, mainland. They may go
 * negative, which records how much has come out of them. Every other account must stay at zero or above.
 */
const isOutside = (account: string) => account.startsWith('~');

export function createLedger(): Ledger {
  return {
    light: {},
    water: {},
    heat: {},
    oxygen: {},
    soil: {},
    cargo: {},
    timber: {},
    food: {},
    fish: {},
    herbs: {},
  };
}

export function balance(ledger: Ledger, unit: UnitName, account: string): number {
  return ledger[unit][account] ?? 0;
}

/** The only way any quantity changes. It debits one account and credits another by the same amount. */
export function move(ledger: Ledger, unit: UnitName, from: string, to: string, amount: number): void {
  if (!Number.isSafeInteger(amount) || amount < 0) throw new Error(`${unit}: cannot move ${amount}`);
  if (amount === 0) return;
  const left = balance(ledger, unit, from) - amount;
  if (left < 0 && !isOutside(from)) throw new Error(`${unit}: ${from} is short by ${-left}`);
  ledger[unit][from] = left;
  ledger[unit][to] = balance(ledger, unit, to) + amount;
}

/** Fills up to a capacity and sends the rest to a named overflow. */
export function fill(
  ledger: Ledger,
  unit: UnitName,
  from: string,
  to: string,
  amount: number,
  capacity: number,
  overflow: string,
): void {
  const fits = Math.min(amount, Math.max(0, capacity - balance(ledger, unit, to)));
  move(ledger, unit, from, to, fits);
  move(ledger, unit, from, overflow, amount - fits);
}

/** Problems with the books: a unit that does not net to zero, or a local account below zero. */
export function audit(ledger: Ledger): string[] {
  return Object.entries(ledger).flatMap(([unit, accounts]) => {
    const net = Object.values(accounts).reduce((sum, amount) => sum + amount, 0);
    const negative = Object.entries(accounts).filter(([name, amount]) => amount < 0 && !isOutside(name));
    return [
      ...(net === 0 ? [] : [`${unit} is out by ${net}`]),
      ...negative.map(([name, amount]) => `${unit}: ${name} is ${amount}`),
    ];
  });
}
