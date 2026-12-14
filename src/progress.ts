import type { World } from "./core/world.ts";

/** The thin line on the right: the frog climbs it toward the flag, and a tick marks the best try so far. */
export class Progress {
  readonly #world: World;
  readonly #element: HTMLElement;
  #row = -1;
  #best = 0;

  constructor(element: HTMLElement, world: World) {
    this.#element = element;
    this.#world = world;
    element.hidden = false;
  }

  hide(): void {
    this.#element.hidden = true;
  }

  /** Call every frame. It only touches the page when the frog has changed rows. */
  update(): void {
    const { frog, furthest, level } = this.#world;
    const row = Math.round(frog.row);
    if (row === this.#row && furthest <= this.#best) return;
    this.#row = row;
    this.#best = Math.max(this.#best, furthest);
    const share = (rows: number): number => Math.min(1, rows / level.length);
    this.#element.style.setProperty("--at", String(share(row)));
    this.#element.style.setProperty("--best", String(share(this.#best)));
    this.#element.ariaValueNow = String(Math.round(share(row) * 100));
  }
}
