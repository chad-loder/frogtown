import { BADGES } from "./core/badges.ts";
import type { Line } from "./core/score.ts";
import { LEVELS } from "./levels/index.ts";

export interface Tally {
  readonly level: string;
  readonly lines: readonly Line[];
  readonly total: number;
  readonly record: boolean;
}

interface Actions {
  readonly play: () => void;
  readonly pick: (index: number) => void;
}

function make(name: string, text: string, className = ""): HTMLElement {
  const element = document.createElement(name);
  element.textContent = text;
  element.className = className;
  return element;
}

/** The screen before and between levels: first the story, after a level its score and the badges. It covers the game, which is being swapped out behind it. */
export class Lobby {
  readonly #root = document.querySelector("#lobby") as HTMLElement;
  readonly #story = this.#root.querySelector(".story") as HTMLElement;
  readonly #tally = this.#root.querySelector(".tally") as HTMLElement;
  readonly #levels = this.#root.querySelector(".levels") as HTMLElement;
  readonly #badges = this.#root.querySelector(".badges") as HTMLElement;
  readonly #play = this.#root.querySelector(".play") as HTMLButtonElement;
  readonly #pick: Actions["pick"];
  #failed = false;
  #playLabel = "";

  constructor({ play, pick }: Actions) {
    this.#pick = pick;
    this.#play.addEventListener("click", () => {
      // Browsers may remember that part of the game failed to download, so only a fresh page helps. Scores are saved.
      if (this.#failed) location.reload();
      else play();
    });
  }

  /** Opens it with the score of the level just finished, or with the story when the game starts. */
  open(tally: Tally | null, earned: readonly string[]): void {
    this.#story.hidden = tally !== null;
    this.#tally.hidden = this.#badges.hidden = !tally;
    this.#playLabel = tally ? "Hop to it" : "Free the frogs!";
    if (tally) {
      const rows = tally.lines.map(({ label, value, points }) => {
        const row = document.createElement("tr");
        row.append(make("th", label), make("td", value), make("td", points < 0 ? `−${-points}` : `+${points}`));
        return row;
      });
      const table = document.createElement("table");
      table.append(...rows);
      const total = make("p", tally.total.toLocaleString("en-US"), "total");
      this.#tally.replaceChildren(make("h2", `${tally.level}: cleared`), table, total);
      if (tally.record) this.#tally.append(make("p", "New best", "record"));
    }
    this.#badges.replaceChildren(
      ...BADGES.map((badge) => {
        const item = make("li", "", earned.includes(badge.id) ? "earned" : "");
        item.append(make("i", badge.icon), make("b", badge.name), make("small", badge.how));
        return item;
      }),
    );
    this.#root.hidden = false;
    this.#root.scrollTop = 0;
  }

  close(): void {
    this.#root.hidden = true;
  }

  loading(picked: number, best: Readonly<Record<string, number>>): void {
    this.#failed = false;
    // Until a level is cleared there is nothing to choose from.
    this.#levels.hidden = Object.keys(best).length === 0;
    this.#levels.replaceChildren(
      ...LEVELS.map(({ id, name }, index) => {
        const button = make("button", name) as HTMLButtonElement;
        const before = LEVELS[index - 1];
        button.type = "button";
        button.disabled = before !== undefined && best[before.id] === undefined;
        button.ariaPressed = String(index === picked);
        const score = best[id]?.toLocaleString("en-US");
        button.append(make("small", button.disabled ? "Locked" : score ? `Best ${score}` : "Not cleared yet"));
        button.addEventListener("click", () => this.#pick(index));
        return button;
      }),
    );
    this.#play.disabled = true;
    this.#play.textContent = "Loading…";
  }

  ready(): void {
    this.#play.disabled = false;
    this.#play.textContent = this.#playLabel;
  }

  failed(): void {
    this.#failed = true;
    this.#play.disabled = false;
    this.#play.textContent = "Didn't load. Try again";
  }
}
