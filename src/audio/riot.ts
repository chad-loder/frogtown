import type { World } from "../core/world.ts";

/** Loops under everything, of different lengths, so together they never repeat. No words in them that one can make out. */
export const LAYERS = ["crowd", "street", "rotor"] as const;
export type Layer = (typeof LAYERS)[number];

/** Heard now and then, one at a time: how loud, and whether it belongs to the crowd, to the police, or to the city. */
const MOMENTS = {
  chant: { loud: 0.42, from: "crowd" },
  drums: { loud: 0.4, from: "crowd" },
  loudspeaker: { loud: 0.3, from: "police" },
  gas: { loud: 0.4, from: "police" },
  bang: { loud: 0.38, from: "city" },
  wail: { loud: 0.11, from: "city" },
} as const;
export type Moment = keyof typeof MOMENTS;
const NAMES = Object.keys(MOMENTS) as Moment[];

export interface Mix {
  /** Over everything, for when the frog is caught or through. */
  readonly all: number;
  readonly layers: Readonly<Record<Layer, number>>;
  /** From 0 to 1: how close the crowd and the police are. */
  readonly crowd: number;
  /** How loud the crowd may chant, from 0 to 1. */
  readonly chants: number;
  readonly police: number;
}

/** 1 within `close` rows and 0 from `far` rows on. */
const nearness = (away: number, close: number, far: number): number => Math.max(0, Math.min(1, (far - away) / (far - close)));

/** `music` is how far the music has come to the foreground, from 0 to 1. The crowd steps back for it, and the rest a little. */
export function mixOf({ street, frog, alive, finished }: World, music = 0): Mix {
  let [friends, shields] = [Infinity, Infinity];
  for (const { row } of street?.friends ?? []) friends = Math.min(friends, Math.abs(row - frog.row));
  for (const line of street?.lines ?? []) shields = Math.min(shields, Math.abs(line.rowAt(frog.x) - frog.row));
  const [crowd, police] = [nearness(friends, 1, 18), nearness(shields, 3, 18)];
  return {
    all: finished ? 0 : alive ? 1 : 0.45,
    layers: {
      crowd: (0.1 + 0.32 * crowd) * (1 - 0.8 * music),
      street: (0.14 + 0.36 * police) * (1 - 0.45 * music),
      rotor: (0.34 + 0.1 * police) * (1 - 0.45 * music),
    },
    crowd,
    chants: 1 - 0.8 * music,
    police,
  };
}

/** Picks what is heard next. Never the same twice in a row, and never at regular times. */
export class Conductor {
  readonly #random: () => number;
  #free: number | null = null;
  #last: Moment | null = null;

  constructor(random: () => number) {
    this.#random = random;
  }

  /** `now` is in seconds. `lengthOf` is null for what has not loaded. */
  next(mix: Mix, now: number, lengthOf: (name: Moment) => number | null): { name: Moment; loud: number; side: number } | null {
    // First the bed alone for a moment.
    this.#free ??= now + 2 + this.#random() * 3;
    if (now < this.#free || mix.all < 1) return null;
    const near = { crowd: mix.crowd, police: mix.police, city: 1 };
    const heard = NAMES.filter((name) => name !== this.#last && lengthOf(name) !== null && near[MOMENTS[name].from] > 0.15);
    const name = heard[Math.floor(this.#random() * heard.length)];
    if (!name) return null;
    const { loud, from } = MOMENTS[name];
    this.#last = name;
    this.#free = now + (lengthOf(name) as number) + 2 + this.#random() * 6;
    return { name, loud: loud * (0.4 + 0.6 * near[from]) * (from === "crowd" ? mix.chants : 1), side: from === "police" ? 0 : this.#random() * 1.4 - 0.7 };
  }
}
