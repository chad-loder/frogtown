import type { Dir } from "./world.ts";

/** CSS pixels a finger travels before it counts as a drag and not a tap. */
const THRESHOLD = 10;
/** A tap closer to the middle of the frog than this is on it, not beside it. */
const ON_FROG = 20;
/**
 * Which way a tap sends the frog. Straight on gets the widest share, because that is most of the game and thumbs are not exact:
 * a tap counts as ahead up to this many columns to the side, or this much sideways per pixel ahead.
 */
const STRAIGHT = { columns: 1, slope: 0.6 };
/** A tap counts as beside the frog up to this many rows ahead or behind, or this much per pixel sideways. */
const BESIDE = { rows: 0.75, slope: 0.4 };
/** Behind the frog there is little room, and going back by mistake is worse than going aside. */
const BESIDE_BEHIND = { rows: 1, slope: 0.6 };
/** Up or down travel that asks for the first hop. */
const FIRST_HOP = 16;
/** Travel during a hop does not count towards the next one, so a quick flick is always one hop. */
const HOP_SECONDS = 0.15;
/** Short stretches are judged together: a single event is often one pixel, which says little about direction. */
const STRETCH = 3;
/** Upward travel this much less steep than straight up, sideways per up, is a diagonal hop. A thumb moving up drifts less. */
const SLANT = 0.65;
/** And this much flatter, it is a sideways drag. Downward a thumb swings more, so less is enough. */
const [FLAT, FLAT_DOWN] = [1.6, 1.25];

/**
 * One finger's gesture. Sideways travel is passed on as it is, for the frog to follow; up or down travel hops it row by
 * row, or diagonally, for as long as the finger keeps going; a tap hops toward where it was, seen from the frog, on release.
 * A tap on the frog itself is forward.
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
    if (Math.abs(dx) >= Math.abs(dy) * (dy < 0 ? FLAT : FLAT_DOWN)) {
      this.#sideways(dx);
      this.#rise *= 0.5;
      this.#slant *= 0.5;
      return;
    }
    if (seconds < this.#hopUntil) return;
    this.#rise -= dy;
    this.#slant += dx;
    if (Math.abs(this.#rise) < (this.#hops ? Math.max(FIRST_HOP, rowPixels) : FIRST_HOP)) return;
    const way = this.#rise < 0 ? "down" : "up";
    const diagonal = Math.abs(this.#slant) > Math.abs(this.#rise) * SLANT;
    this.#hop(!diagonal ? way : this.#slant < 0 ? `${way}-left` : `${way}-right`);
    this.#rise = this.#slant = 0;
    this.#hops++;
    this.#hopUntil = seconds + HOP_SECONDS;
  }

  /** `frogX` and `frogY` are where the frog is on screen; `rowPixels` is how tall one row is there. */
  up(frogX: number, frogY: number, rowPixels: number): void {
    if (this.#down && this.#travel < THRESHOLD) this.#hop(toward(this.#x - frogX, this.#y - frogY, rowPixels));
    this.#down = false;
  }

  cancel(): void {
    this.#down = false;
  }
}

/** The hop for a tap this far to the right of the frog and below it, in pixels. */
export function toward(right: number, below: number, rowPixels: number): Dir {
  const [aside, away] = [Math.abs(right), Math.abs(below)];
  const side = right < 0 ? "left" : "right";
  const beside = below > 0 ? BESIDE_BEHIND : BESIDE;
  if (away <= Math.max(beside.rows * rowPixels, beside.slope * aside)) {
    // Right above or below, or on it.
    return aside > ON_FROG && aside > away * 0.8 ? side : below > ON_FROG ? "down" : "up";
  }
  const way = below > 0 ? "down" : "up";
  return aside <= Math.max(STRAIGHT.columns * rowPixels, STRAIGHT.slope * away) ? way : `${way}-${side}`;
}
