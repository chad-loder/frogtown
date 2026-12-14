import { Drag } from "./core/drag.ts";
import type { Dir } from "./core/world.ts";
import type { Game } from "./game.ts";

const KEYS: Partial<Record<string, Dir>> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
  KeyW: "up",
  KeyS: "down",
  KeyA: "left",
  KeyD: "right",
  KeyQ: "up-left",
  KeyE: "up-right",
  KeyZ: "down-left",
  KeyC: "down-right",
};

/** `playing` gives the level being played right now, or null in the lobby. */
export function listen(target: HTMLElement, playing: () => Game | null): void {
  const drag = new Drag(
    (pixels) => {
      const game = playing();
      game?.world.drag(pixels / game.view.columnPixels);
    },
    (dir) => playing()?.world.hop(dir),
  );
  let finger: number | null = null;

  // The newest finger wins, so play can alternate thumbs.
  target.addEventListener("pointerdown", (e) => {
    finger = e.pointerId;
    drag.down(e.clientX, e.clientY);
  });
  target.addEventListener("pointermove", (e) => {
    const game = playing();
    if (game && e.pointerId === finger) drag.move(e.clientX, e.clientY, e.timeStamp / 1000, game.view.columnPixels);
  });
  target.addEventListener("pointerup", (e) => {
    const game = playing();
    if (!game || e.pointerId !== finger) return;
    const { x, y } = game.view.frogOnScreen();
    drag.up(x, y, game.view.columnPixels);
  });
  target.addEventListener("pointercancel", (e) => {
    if (e.pointerId === finger) drag.cancel();
  });
  window.addEventListener("keydown", (e) => {
    const dir = KEYS[e.code];
    const game = playing();
    if (!dir || !game || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    if (!e.repeat) game.world.hop(dir);
  });
}
