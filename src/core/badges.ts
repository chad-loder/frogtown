import type { World } from "./world.ts";

export interface Badge {
  /** Saved on the player's phone, so never change one. */
  readonly id: string;
  readonly icon: string;
  readonly name: string;
  readonly how: string;
  /** Looked at after every tick. */
  readonly earned: (world: World) => boolean;
}

const streak = (hops: number, id: string, icon: string, name: string): Badge => ({
  id, icon, name,
  how: `${hops} quick hops straight ahead`,
  earned: (world) => world.streak >= hops,
});

/** Every badge there is. Add a line here and it works everywhere. */
export const BADGES: readonly Badge[] = [
  streak(5, "streak-5", "🐸", "Straight Shot"),
  streak(10, "streak-10", "🚸", "Jaywalker"),
  streak(15, "streak-15", "🔥", "Can't Stop, Won't Stop"),
  streak(20, "streak-20", "🚨", "Sig Alert"),
];

/** Keeps track of which badges the player has. */
export class Badges {
  readonly #earned: Set<string>;

  constructor(earned: Iterable<string>) {
    this.#earned = new Set(earned);
  }

  get earned(): string[] {
    return [...this.#earned];
  }

  /** The badges that were earned just now, each only once ever. */
  check(world: World): Badge[] {
    const fresh = BADGES.filter((badge) => !this.#earned.has(badge.id) && badge.earned(world));
    for (const badge of fresh) this.#earned.add(badge.id);
    return fresh;
  }
}
