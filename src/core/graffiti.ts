import { Random } from "../art/random.ts";

export const STYLES = ["tag", "throw-up", "piece", "drawing"] as const;
export type StickerStyle = (typeof STYLES)[number];

/** Something painted once on the sheet, to be put on the walls any number of times. Sizes are in its pixels. */
export interface Sticker {
  name: string;
  style: StickerStyle;
  /** Never used as filling. */
  rare: boolean;
  /** Painted in white, so it can take any ink. */
  inked: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** One that a level file puts in an exact place. */
export interface GraffitiSpot {
  text: string;
  style: StickerStyle;
  row: number;
  side: "left" | "right";
  height: number;
  size: number;
  chance: number;
}

export interface Placed {
  sticker: Sticker;
  side: -1 | 1;
  /** Of its middle: the row, and how far up the slope, from 0 at the foot to 1 at the rim. */
  row: number;
  up: number;
  size: number;
  tilt: number;
  /** Any number; the art picks an ink from it. */
  ink: number;
  strength: number;
}

/** Rows of wall the camera sees before the start and beyond the finish. */
const BEFORE = 10;
const BEYOND = 28;
/** The slope is this many rows long. */
export const SLOPE = 4;
/** Upright phones show the wall only up to here. What is meant to be read has to fit below. */
const SEEN = 0.42;
/** How often each rare one turns up at all. */
const RARELY = 0.2;

/** Deals out everything once, in random order, before anything comes back. */
export class Deck<T> {
  readonly #items: readonly T[];
  readonly #random: Random;
  #left: T[] = [];
  #last: T | undefined;

  constructor(items: readonly T[], random: Random) {
    this.#items = items;
    this.#random = random;
  }

  next(): T {
    if (this.#left.length === 0) this.#left = [...this.#items];
    let at = Math.floor(this.#random.next() * this.#left.length);
    // Not twice in a row across two rounds either.
    if (this.#left[at] === this.#last && this.#left.length > 1) at = (at + 1) % this.#left.length;
    this.#last = this.#left.splice(at, 1)[0] as T;
    return this.#last;
  }
}

/** Half the size on the wall, in rows, along it and up the slope. `detail` is the pixels per row. */
function reach({ sticker, size }: Placed, detail: number): [number, number] {
  return [(sticker.width * size) / detail / 2, (sticker.height * size) / detail / 2];
}

export function overlap(a: Placed, b: Placed, detail: number): boolean {
  if (a.side !== b.side) return false;
  const [[aw, ah], [bw, bh]] = [reach(a, detail), reach(b, detail)];
  return Math.abs(a.row - b.row) < aw + bw && Math.abs(a.up - b.up) * SLOPE < ah + bh;
}

export interface Walls {
  seed: number;
  /** Rows to the finish. */
  length: number;
  graffiti: readonly GraffitiSpot[];
}

/**
 * Covers both walls of a whole level, in the order to paint them. `seed` decides the usual ones, so a level has its own
 * walls that a player can get to know. `luck` is different on every visit, and decides which of the rare ones are there.
 */
export function placeGraffiti(stickers: readonly Sticker[], { seed, length, graffiti }: Walls, luck: number, detail: number): Placed[] {
  const random = new Random(seed + 4000);
  // What the level file puts somewhere is only there.
  const asked = new Set(graffiti.map(({ text }) => text));
  const common = stickers.filter(({ rare, name, style }) => !rare && !(style === "drawing" && asked.has(name)));
  const versions = (style: StickerStyle, name: string): Sticker[] => stickers.filter((s) => s.style === style && s.name === name);
  const deck = (style: StickerStyle): (() => Sticker) => {
    const names = new Deck([...new Set(common.filter((s) => s.style === style).map(({ name }) => name))], random);
    return () => random.pick(versions(style, names.next()));
  };
  const [tags, throwUps, pieces, drawings] = [deck("tag"), deck("throw-up"), deck("piece"), deck("drawing")];
  const put = (sticker: Sticker, side: -1 | 1, row: number, up: number, size: number, tilt: number, strength = 1): Placed => {
    // Never off the wall.
    const half = (sticker.height * size) / detail / 2 / SLOPE;
    return { sticker, side, row, up: Math.max(half, Math.min(1 - half, up)), size, tilt: random.between(-tilt, tilt), ink: random.next(), strength };
  };
  const last = length + BEYOND;
  const sides = [-1, 1] as const;

  // In layers, as on a real wall: faded tags, then the big ones with room around them, then what fits in between.
  const faded: Placed[] = [];
  for (let row = -BEFORE; row < last; row += 0.8) {
    for (const side of sides) faded.push(put(tags(), side, row + random.next(), random.between(0.05, 0.6), random.between(0.5, 1.2), 0.14, random.between(0.35, 0.65)));
  }
  const fits = (one: Placed, others: readonly Placed[]): boolean => !others.some((other) => overlap(one, other, detail));
  // The two walls take turns, so the same piece is never across from itself.
  const fresh: Placed[] = [];
  for (let row = -BEFORE, side: -1 | 1 = -1; row < last; row += random.between(6.5, 8.5), side = side < 0 ? 1 : -1) {
    fresh.push(put(pieces(), side, row, SEEN / 2, random.between(0.66, 0.72), 0.02));
  }
  /** Tries a few places every so many rows. What does not fit waits for the next gap, so nothing is left out. */
  const squeezeIn = (next: () => Sticker, every: number, tries: number, size: [number, number], height: () => number, tilt: number, strength: number): void => {
    let sticker = next();
    for (let row = -BEFORE; row < last; row += every) {
      for (const side of sides) {
        for (let i = 0; i < tries; i++) {
          const one = put(sticker, side, row + random.between(0, every + 1), height(), random.between(...size), tilt, strength);
          if (!fits(one, fresh)) continue;
          fresh.push(one);
          sticker = next();
          break;
        }
      }
    }
  };
  squeezeIn(drawings, 5, 12, [0.5, 0.75], () => random.between(0.04, SEEN - 0.14), 0.12, 1);
  // Now and then one higher up, for wide screens.
  squeezeIn(throwUps, 1, 2, [0.55, 0.9], () => (random.next() < 0.35 ? random.between(0.6, 0.75) : random.between(0.16, 0.26)), 0.06, 1);
  squeezeIn(tags, 0.6, 12, [0.4, 0.9], () => random.between(0.04, SEEN - 0.05), 0.12, 0.95);
  squeezeIn(tags, 2, 12, [0.6, 1.1], () => random.between(0.04, 0.7), 0.12, 0.95);

  // What was asked for goes on top, and whatever was in its way goes.
  const lucky = new Random(Math.floor(luck * 2 ** 31));
  const special: Placed[] = [];
  for (const { text, style, row, side, height, size, chance } of graffiti) {
    const found = versions(style, text);
    if (found.length === 0 || lucky.next() >= chance) continue;
    special.push({ ...put(lucky.pick(found), side === "left" ? -1 : 1, row, height, size, 0.03), ink: lucky.next() });
  }
  for (const name of new Set(stickers.filter((s) => s.rare && !asked.has(s.name)).map((s) => s.name))) {
    if (lucky.next() >= RARELY) continue;
    const one = put(lucky.pick(versions("tag", name)), lucky.pick(sides), lucky.between(3, length - 3), lucky.between(0.1, SEEN - 0.1), 0.85, 0.06);
    special.push({ ...one, ink: lucky.next() });
  }
  return [...faded, ...fresh.filter((one) => fits(one, special)), ...special];
}
