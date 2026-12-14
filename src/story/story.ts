import type { Sounds } from "../audio/sounds.ts";
import type { Level } from "../levels/schema.ts";
import poster from "./poster.ts";
import { SCENES, type Scene } from "./scenes.ts";

const find = (selector: string): HTMLElement => document.querySelector(selector) as HTMLElement;

/** A scene with its drawing, ready to play. */
export interface Loaded {
  readonly scene: Scene;
  readonly art: string;
}

export async function loadScene(name: Level["intro"]): Promise<Loaded | null> {
  if (!name) return null;
  const scene: Scene = SCENES[name];
  // Fetched ahead, so it does not pop in late. The scene plays without it if that fails.
  const picture = new Image();
  picture.src = poster;
  const [{ default: art }] = await Promise.all([scene.art(), picture.decode().catch(() => undefined)]);
  return { scene, art };
}

/** Plays a scene over everything else. Done when it ends or the player skips it. */
export function playScene({ scene, art }: Loaded, sounds: Pick<Sounds, "playSoon">): Promise<void> {
  const root = find("#scene");
  const picture = root.querySelector(".picture") as HTMLElement;
  const caption = root.querySelector(".caption") as HTMLElement;
  const skip = root.querySelector(".skip") as HTMLButtonElement;
  scene.lines.forEach(({ at }, i) => picture.style.setProperty(`--beat-${i}`, `${at}s`));
  picture.ariaLabel = scene.alt;
  // Our own drawing from the build, so this is safe. Its animations start now.
  picture.innerHTML = art;
  picture.querySelector("image.poster")?.setAttribute("href", poster);
  root.hidden = false;
  skip.focus({ preventScroll: true });
  if (scene.sound) sounds.playSoon(scene.sound);

  const say = ({ who, text }: Scene["lines"][number]): void => {
    const words = document.createElement("span");
    words.textContent = text;
    const name = document.createElement("b");
    name.textContent = who ?? "";
    caption.replaceChildren(...(who ? [name] : []), words);
  };
  return new Promise((resolve) => {
    const timers = scene.lines.map((line) => setTimeout(say, line.at * 1000, line));
    const end = (): void => {
      timers.forEach(clearTimeout);
      skip.removeEventListener("click", end);
      root.hidden = true;
      picture.replaceChildren();
      caption.replaceChildren();
      resolve();
    };
    timers.push(setTimeout(end, scene.seconds * 1000));
    skip.addEventListener("click", end);
  });
}

/** Says where we are and what to do, over the first seconds of a level. Play goes on meanwhile. */
export function showGoal({ name, goal }: Level): void {
  const root = find("#goal");
  const [place, words] = [document.createElement("b"), document.createElement("span")];
  place.textContent = name;
  words.textContent = goal;
  root.replaceChildren(place, words);
  for (const animation of root.getAnimations()) animation.cancel();
  root.animate({ opacity: [0, 1, 1, 0], offset: [0, 0.07, 0.85, 1] }, 4200);
}
