const WINDOW = 60;
const SLOW_FRAME = 1 / 50;
const STEP_DOWN = 0.8;
const WORTHWHILE = 0.9;

/**
 * Lowers the render scale while frames are slow. If lowering it did not help, the limit is elsewhere (an iPhone in
 * Low Power Mode draws at 30 Hz whatever the size), so it takes the last step back and stops.
 */
export class AdaptiveResolution {
  scale: number;
  readonly #min: number;
  #frames = 0;
  #sum = 0;
  #before: { scale: number; average: number } | null = null;
  #done = false;

  constructor(max: number, min: number) {
    this.scale = max;
    this.#min = Math.min(min, max);
  }

  /** Feed one frame time in seconds. Returns true when `scale` changed. */
  sample(frame: number): boolean {
    // Ignore pauses.
    if (this.#done || frame > 0.25) return false;
    this.#sum += frame;
    if (++this.#frames < WINDOW) return false;
    const average = this.#sum / this.#frames;
    this.#frames = this.#sum = 0;

    if (this.#before && average > this.#before.average * WORTHWHILE) {
      this.scale = this.#before.scale;
      this.#done = true;
      return true;
    }
    this.#before = null;
    if (average <= SLOW_FRAME || this.scale <= this.#min) return false;
    this.#before = { scale: this.scale, average };
    this.scale = Math.max(this.#min, this.scale * STEP_DOWN);
    return true;
  }
}
