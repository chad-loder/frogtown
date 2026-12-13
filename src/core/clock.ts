/** Longest frame to catch up on. A longer one is a pause (hidden tab, phone call), not slow play. */
const MAX_FRAME = 0.1;

/** Turns uneven display frames into fixed simulation ticks, so 30, 60 and 120 Hz screens play the same. */
export class FixedClock {
  readonly #step: number;
  #spare = 0;

  constructor(step: number) {
    this.#step = step;
  }

  /** Runs the ticks due after `elapsed` seconds. Returns how far the display is into the next tick, 0 to 1. */
  advance(elapsed: number, tick: () => void): number {
    this.#spare += Math.min(Math.max(elapsed, 0), MAX_FRAME);
    while (this.#spare >= this.#step) {
      this.#spare -= this.#step;
      tick();
    }
    return this.#spare / this.#step;
  }
}
