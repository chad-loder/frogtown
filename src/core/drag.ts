import type { Dir } from "./world.ts";

/** CSS pixels a finger travels before it counts as a drag and not a tap. */
const THRESHOLD = 10;
/** A tap closer to the middle of the frog than this is on it, not beside it. */
const ON_FROG = 20;
/** Behind the frog there is little room and the pointer is usually ahead of it, so that side gets a wider share. */
const BEHIND = 1.5;
/** Up or down travel that asks for the first hop. */
const FIRST_HOP = 16;
/** Travel during a hop does not count towards the next one, so a quick flick is always one hop. */
const HOP_SECONDS = 0.15;
/** Short stretches are judged together: a single event is often one pixel, which says little about direction. */
const STRETCH = 3;
/** Upward travel this much less steep than straight up, sideways per up, is a diagonal hop. A thumb moving up drifts less. */
const SLANT = 0.65;
/** And this much flatter, it is a sideways drag. */
const FLAT = 1.6;

/**
 * One finger's gesture. Sideways travel is passed on as it is, for the frog to follow; up or down travel hops it row by
 * row, or diagonally ahead, for as long as the finger keeps going; a tap beside or behind the frog hops that way on release, and any other tap forward.
 */
export class Drag {
  readonly #sideways: (pixels: number) => void;
  readonly #hop: (dir: Dir) => void;
  #x = 0;
  #y = 0;
  #down = false;
  #travel = 0;
  #rise = 0;
  #slant = 0;
  #hops = 0;
  #hopUntil = 0;

  constructor(sideways: (pixels: number) => void, hop: (dir: Dir) => void) {
    this.#sideways = sideways;
    this.#hop = hop;
  }

  down(x: number, y: number): void {
    this.#x = x;
    this.#y = y;
    this.#down = true;
    this.#travel = this.#rise = this.#slant = this.#hops = this.#hopUntil = 0;
  }

  /** `seconds` is when it happened; `rowPixels` is how tall one row is on screen. */
  move(x: number, y: number, seconds: number, rowPixels: number): void {
    const dx = x - this.#x;
    const dy = y - this.#y;
    if (!this.#down || Math.hypot(dx, dy) < STRETCH) return;
    this.#x = x;
    this.#y = y;
    this.#travel += Math.hypot(dx, dy);

    // A finger never moves perfectly straight, so each stretch counts for the direction it mostly goes.
    if (Math.abs(dx) >= Math.abs(dy) * (dy < 0 ? FLAT : 1)) {
      this.#sideways(dx);
      this.#rise *= 0.5;
      this.#slant *= 0.5;
      return;
    }
    if (seconds < this.#hopUntil) return;
    this.#rise -= dy;
    this.#slant += dx;
    if (Math.abs(this.#rise) < (this.#hops ? Math.max(FIRST_HOP, rowPixels) : FIRST_HOP)) return;
    const diagonal = Math.abs(this.#slant) > this.#rise * SLANT;
    this.#hop(this.#rise < 0 ? "down" : !diagonal ? "up" : this.#slant < 0 ? "up-left" : "up-right");
    this.#rise = this.#slant = 0;
    this.#hops++;
    this.#hopUntil = seconds + HOP_SECONDS;
  }

  /** `frogX` and `frogY` are where the frog is on screen. */
  up(frogX: number, frogY: number): void {
    if (this.#down && this.#travel < THRESHOLD) {
      const dx = this.#x - frogX;
      const below = this.#y - frogY;
      if (Math.abs(dx) > Math.max(ON_FROG, below > 0 ? below * BEHIND : -below)) this.#hop(dx < 0 ? "left" : "right");
      else this.#hop(below > ON_FROG ? "down" : "up");
    }
    this.#down = false;
  }

  cancel(): void {
    this.#down = false;
  }
}
