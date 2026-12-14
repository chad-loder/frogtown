/** The latest values of one measurement. Recording allocates nothing, so measuring does not cause the stutter it looks for. */
class Ring {
  readonly #values: Float32Array<ArrayBuffer>;
  #count = 0;

  constructor(size: number) {
    this.#values = new Float32Array(size);
  }

  add(value: number): void {
    this.#values[this.#count++ % this.#values.length] = value;
  }

  summary(): Summary {
    const sorted = this.#values.slice(0, this.#count).sort();
    const at = (share: number): number => round(sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))] ?? 0);
    return { p50: at(0.5), p95: at(0.95), p99: at(0.99), max: at(1) };
  }
}

const round = (value: number): number => Math.round(value * 100) / 100;

export interface Summary {
  p50: number;
  p95: number;
  p99: number;
  max: number;
}

/** Adds up how long each part of a frame takes. All times are in milliseconds. */
export class Recorder {
  readonly #size: number;
  readonly #rings = new Map<string, Ring>();
  readonly #started = new Map<string, number>();
  readonly #sums = new Map<string, number>();
  frames = 0;
  /** Frames that came later than 25 ms after the one before: visible at 60 Hz. */
  late = 0;

  constructor(size = 1200) {
    this.#size = size;
  }

  begin(part: string, now: number): void {
    this.#started.set(part, now);
  }

  end(part: string, now: number): void {
    this.#sums.set(part, (this.#sums.get(part) ?? 0) + now - (this.#started.get(part) ?? now));
  }

  /** Closes a frame. A part that ran several times in it counts once, with the sum. */
  frame(interval: number): void {
    this.frames++;
    if (interval > 25) this.late++;
    this.#ring("interval").add(interval);
    for (const [part, sum] of this.#sums) {
      this.#ring(part).add(sum);
      this.#sums.set(part, 0);
    }
  }

  summary(): Record<string, Summary> {
    return Object.fromEntries([...this.#rings].map(([part, ring]) => [part, ring.summary()]));
  }

  #ring(part: string): Ring {
    let ring = this.#rings.get(part);
    if (!ring) this.#rings.set(part, (ring = new Ring(this.#size)));
    return ring;
  }
}
