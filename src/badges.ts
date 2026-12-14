import type { Badge } from "./core/badges.ts";

const SHOWN_MS = 2800;

/** Announces new badges one after the other. */
export class BadgeToast {
  readonly #element: HTMLElement;
  readonly #waiting: Badge[] = [];
  #busy = false;

  constructor(element: HTMLElement) {
    this.#element = element;
  }

  show(badge: Badge): void {
    this.#waiting.push(badge);
    if (!this.#busy) void this.#next();
  }

  async #next(): Promise<void> {
    this.#busy = true;
    try {
      await this.#showAll();
    } finally {
      this.#busy = false;
    }
  }

  async #showAll(): Promise<void> {
    for (let badge = this.#waiting.shift(); badge; badge = this.#waiting.shift()) {
      const part = (name: string, text: string): HTMLElement => {
        const element = document.createElement(name);
        element.textContent = text;
        return element;
      };
      this.#element.replaceChildren(part("i", badge.icon), part("b", badge.name), part("small", badge.how));
      const away = { opacity: 0, transform: "translate(-50%, -120%) rotate(-2deg)" };
      const here = { opacity: 1, transform: "translate(-50%, 0) rotate(-2deg)" };
      await this.#element.animate(
        [away, { ...here, offset: 0.09, easing: "linear" }, { ...here, offset: 0.9, easing: "ease-in" }, away],
        { duration: SHOWN_MS, easing: "cubic-bezier(0.2, 1.6, 0.4, 1)" },
      ).finished;
    }
  }
}
