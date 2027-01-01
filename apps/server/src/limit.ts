/** Lets a caller act `burst` times at once and `perSecond` times a second after that. */
export class Limit {
  private left: number;
  private last = Date.now();

  constructor(
    private readonly burst: number,
    private readonly perSecond: number,
  ) {
    this.left = burst;
  }

  take(): boolean {
    const now = Date.now();
    this.left = Math.min(this.burst, this.left + ((now - this.last) / 1000) * this.perSecond);
    this.last = now;
    if (this.left < 1) return false;
    this.left -= 1;
    return true;
  }

  get full(): boolean {
    return this.left + ((Date.now() - this.last) / 1000) * this.perSecond >= this.burst;
  }
}

/** One limit for each address, forgotten once it has recovered. */
export class Limits {
  private readonly each = new Map<string, Limit>();

  constructor(
    private readonly burst: number,
    private readonly perSecond: number,
  ) {}

  take(address: string): boolean {
    if (this.each.size > 1000) {
      for (const [key, limit] of this.each) if (limit.full) this.each.delete(key);
    }
    let limit = this.each.get(address);
    if (!limit) this.each.set(address, (limit = new Limit(this.burst, this.perSecond)));
    return limit.take();
  }
}
