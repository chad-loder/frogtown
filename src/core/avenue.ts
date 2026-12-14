import type { Level } from "../levels/schema.ts";
import { type Mover, MOVERS } from "./movers.ts";

/** Rows past both ends of the street where cars come and go, out of sight. */
const [BEFORE, BEYOND] = [16, 34];
/** Half of how wide a car is, and the frog beside it, in columns. */
const [HALF_WIDTH, FROG_WIDE, FROG_LONG] = [0.43, 0.22, 0.3];
/** A driver honks this many seconds before reaching a frog that cannot see the car coming. */
const HONK = 1.1;
/**
 * Drivers swerve at the last moment: they start this many rows before their bumper is at a hole, and are over when it is.
 * Behind it they come back as late. So right beside a hole is no place to rest.
 */
const SWERVE = 1.05;

export interface Car {
  readonly kind: Mover;
  /** The lane it goes back to after each hole. */
  readonly column: number;
  /** Rows per second. Above 0 it drives the way the frog goes, and comes from behind. */
  readonly speed: number;
  readonly from: number;
}

/**
 * Traffic up and down a street instead of across it. Where a car is only depends on the time, so there is nothing to
 * keep in step: each one goes round a loop that is longer than the street.
 *
 * Both lanes of one direction are a single line of cars, all at one speed, dealt out over the lanes. No two are ever side
 * by side, so where a lane is closed they fit into the other one like a zipper.
 */
export class Avenue {
  readonly cars: Car[] = [];
  readonly #loop: number;
  /** For each column: its holes, from edge to edge in rows, and the lane to go to. */
  readonly #holes = new Map<number, { readonly other: number; readonly holes: readonly (readonly [number, number])[] }>();
  #honked: Car | null = null;

  /** `pick` chooses what each car is, `closed` says where there is no road. `hash` gives the same numbers in every run. */
  constructor(
    { avenue, length, seed }: Level,
    hash: (seed: number, row: number, salt: number) => number,
    pick: (column: number, index: number) => Mover,
    closed: (column: number, row: number) => boolean,
  ) {
    this.#loop = length + BEFORE + BEYOND;
    for (const { columns, speed, gap: [least, most] } of avenue) {
      const own: { kind: Mover; at: number }[] = [];
      const first = columns[0] as number;
      let at = 0;
      for (let i = 0; ; i++) {
        const kind = pick(first, i);
        const next = at + MOVERS[kind] + least + hash(seed, first + 10, i + 70) * (most - least);
        if (next > this.#loop) break;
        own.push({ kind, at: at + MOVERS[kind] / 2 });
        at = next;
      }
      // What is left over goes between all of them, so there is no one big hole.
      const spare = (this.#loop - at) / own.length;
      own.forEach((car, i) => {
        let column = columns[Math.floor(hash(seed, first + 30, i + 70) * columns.length)] as number;
        // At most two in a row in one lane, so the other never stays empty for long.
        const [before, last] = this.cars.slice(this.cars.length - Math.min(i, 2));
        if (last && before?.column === column && last.column === column) column = columns.find((one) => one !== column) ?? column;
        this.cars.push({ kind: car.kind, column, speed, from: car.at + i * spare });
      });
      for (const column of columns) {
        const other = columns.find((one) => one !== column) ?? column;
        const holes: [number, number][] = [];
        for (let row = 0; row <= length; row++) {
          if (!closed(column, row)) continue;
          const last = holes.at(-1);
          if (last?.[1] === row - 0.5) last[1] = row + 0.5;
          else holes.push([row - 0.5, row + 0.5]);
        }
        this.#holes.set(column, { other, holes });
      }
    }
  }

  rowOf({ from, speed }: Car, time: number): number {
    return ((((from + speed * time) % this.#loop) + this.#loop) % this.#loop) - BEFORE;
  }

  /** Where across the street a car is when it gets to this row. */
  xAt({ column, kind }: Car, row: number): number {
    const way = this.#holes.get(column);
    if (!way) return column;
    const half = MOVERS[kind] / 2;
    let left = Infinity;
    for (const [from, to] of way.holes) left = Math.min(left, Math.max(from - row, row - to) - half);
    const over = Math.max(0, Math.min(1, (SWERVE - left) / (SWERVE - 0.05)));
    return column + (way.other - column) * over * over * (3 - 2 * over);
  }

  /** The car that touches this spot, or comes closer than `room` rows to it. */
  hit(x: number, row: number, time: number, room = 0): Car | null {
    for (const car of this.cars) {
      const at = this.rowOf(car, time);
      if (Math.abs(at - row) >= MOVERS[car.kind] / 2 + FROG_LONG + room) continue;
      if (Math.abs(this.xAt(car, at) - x) < HALF_WIDTH + FROG_WIDE) return car;
    }
    return null;
  }

  /** Whether a car comes up from behind just now. Says so once for each. */
  honks(x: number, row: number, time: number): boolean {
    for (const car of this.cars) {
      if (car.speed < 0 || car === this.#honked) continue;
      // It matters where the car will be when its bumper gets here, and the rest of it.
      const bumper = row - MOVERS[car.kind] / 2 - FROG_LONG;
      if (![bumper, row].some((at) => Math.abs(this.xAt(car, at) - x) < HALF_WIDTH + FROG_WIDE)) continue;
      const left = (row - this.rowOf(car, time) - MOVERS[car.kind] / 2) / car.speed;
      if (left < 0 || left > HONK) continue;
      this.#honked = car;
      return true;
    }
    return false;
  }
}
