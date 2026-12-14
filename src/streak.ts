import { heat, SHOWN_FROM, type World } from "./core/world.ts";

/** The count that follows the frog. It sits behind it, so it never covers what is coming. */
export class StreakCounter {
  readonly #element: HTMLElement;
  readonly #world: World;
  #shown = 0;

  constructor(element: HTMLElement, world: World) {
    this.#element = element;
    this.#world = world;
  }

  clear(): void {
    for (const animation of this.#element.getAnimations()) animation.cancel();
  }

  /** Call every frame with where the frog is and how wide a column is, in CSS pixels. */
  update(frog: { x: number; y: number }, column: number): void {
    const { streak } = this.#world;
    const count = streak >= SHOWN_FROM ? streak : 0;
    if (count) this.#element.style.translate = `${frog.x}px ${frog.y + column * 1.25}px`;
    if (count === this.#shown) return;
    const ended = count === 0;
    this.#shown = count;
    if (!ended) {
      this.#element.textContent = `×${count}`;
      this.#element.style.setProperty("--heat", String(heat(count)));
    }
    // Each hop kicks it; the end lets it drop.
    this.clear();
    this.#element.animate(
      ended
        ? [{ opacity: 1, scale: 1 }, { opacity: 0, scale: 0.6 }]
        : [{ opacity: 1, scale: 1.5 + heat(count) * 0.5 }, { opacity: 1, scale: 1 }],
      { duration: ended ? 450 : 180, easing: "ease-out", fill: "forwards" },
    );
  }
}
