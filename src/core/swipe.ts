import type { Dir } from "./world.ts";

/** CSS pixels a finger travels before it counts as a swipe. */
const THRESHOLD = 16;

/** One finger's gesture: hops as soon as the direction is clear, and a tap hops forward on release. */
export class Swipe {
  #x = 0;
  #y = 0;
  #open = false;

  down(x: number, y: number): void {
    this.#x = x;
    this.#y = y;
    this.#open = true;
  }

  move(x: number, y: number): Dir | null {
    const dx = x - this.#x;
    const dy = y - this.#y;
    if (!this.#open || Math.max(Math.abs(dx), Math.abs(dy)) < THRESHOLD) return null;
    this.#open = false;
    if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? "right" : "left";
    return dy > 0 ? "down" : "up";
  }

  up(): Dir | null {
    const tapped = this.#open;
    this.#open = false;
    return tapped ? "up" : null;
  }

  cancel(): void {
    this.#open = false;
  }
}
