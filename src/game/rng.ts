export class SeededRng {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  next(): number {
    this.state ^= this.state << 13;
    this.state ^= this.state >>> 17;
    this.state ^= this.state << 5;
    return ((this.state >>> 0) % 1_000_000) / 1_000_000;
  }

  nextInt(min: number, maxExclusive: number): number {
    return Math.floor(this.next() * (maxExclusive - min)) + min;
  }

  chance(probability: number): boolean {
    return this.next() < probability;
  }

  pickWeighted<T extends { weight: number }>(items: T[]): T {
    const total = items.reduce((sum, item) => sum + item.weight, 0);
    const roll = this.next() * total;
    let cumulative = 0;
    for (const item of items) {
      cumulative += item.weight;
      if (roll <= cumulative) {
        return item;
      }
    }
    return items[items.length - 1];
  }
}
